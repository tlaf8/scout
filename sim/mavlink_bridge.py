#!/usr/bin/env python3
"""
MAVLink → WebSocket bridge for the Scout GCS.

Connects to ArduPilot SITL on TCP 5760, subscribes to telemetry messages,
and streams JSON state updates to ws://localhost:8765.

Usage (with ArduPilot venv active):
    python3 sim/mavlink_bridge.py

The GCS connects to ws://localhost:8765 and receives JSON objects shaped
like UavStatus from gcs/src/types.ts, plus a 'track' array of {lat,lon}.
"""

import asyncio
import json
import math
import time
from pymavlink import mavutil
import websockets
import websockets.server
from mock_mission import WAYPOINTS, ALTITUDE_M, SPEED_MPS, segment_m, bearing as mock_bearing

SITL_HOST = "127.0.0.1"
SITL_PORT = 5760
WS_HOST = "localhost"
WS_PORT = 8765

# ArduPlane flight mode names by custom_mode number
PLANE_MODES = {
    0: "Manual", 1: "Circle", 2: "Stabilize", 3: "Training",
    4: "Acro", 5: "FBW-A", 6: "FBW-B", 7: "Cruise", 8: "Autotune",
    10: "Auto", 11: "RTL", 12: "Loiter", 13: "Takeoff", 14: "Avoid ADSB",
    15: "Guided", 17: "QSTABILIZE", 18: "QHOVER", 19: "QLOITER",
    20: "QLAND", 21: "QRTL", 22: "QAUTOTUNE", 23: "QACRO", 24: "Thermal",
}


class BridgeState:
    def __init__(self):
        self.connected = False
        self.battery_pct = 0
        self.battery_voltage = 0.0
        self.gps_fix = "lost"       # 'ok' | 'degraded' | 'lost'
        self.hdop = 99.9
        self.accuracy_m = 99.9
        self.lat = 0.0
        self.lon = 0.0
        self.alt_agl_m = 0.0
        self.ground_speed_mps = 0.0
        self.heading_deg = 0.0
        self.mode = "Unknown"
        self.last_heartbeat_ts = 0.0
        self.track = []             # list of {lat, lon}
        self.last_track_lat = None
        self.last_track_lon = None
        self.link_latency_ms = 0
        self.mock_active = False
        # Shared MAVLink connection (set after first heartbeat so the WebSocket
        # handler can send outgoing MAVLink commands without its own connection).
        self.mav = None
        # Waypoints pending upload: list of {lat, lon, alt} with home at index 0.
        # Set by the handler; cleared by the reader on MISSION_ACK.
        self.upload_pending: list | None = None

    def to_json(self):
        link_quality = "good"
        age = time.time() - self.last_heartbeat_ts
        if age > 5:
            link_quality = "lost"
        elif age > 2:
            link_quality = "weak"

        return {
            "mockActive": self.mock_active,
            "uav": {
                "connected": self.connected,
                "batteryPct": self.battery_pct,
                "batteryMinutes": max(0, round(self.battery_pct * 0.4)),  # rough estimate
                "gps": {
                    "fix": self.gps_fix,
                    "hdop": round(self.hdop, 1),
                    "accuracyM": round(self.accuracy_m, 1),
                },
                "position": {"lat": self.lat, "lon": self.lon},
                "altitudeAglM": round(self.alt_agl_m, 1),
                "groundSpeedMps": round(self.ground_speed_mps, 1),
                "headingDeg": round(self.heading_deg, 1),
                "link": {"quality": link_quality, "latencyMs": self.link_latency_ms},
                "mode": self.mode,
            },
            "track": self.track[-500:],  # cap at 500 points
        }

    def update_track(self):
        if self.lat == 0.0 and self.lon == 0.0:
            return
        if self.last_track_lat is None:
            self.track.append({"lat": self.lat, "lon": self.lon})
            self.last_track_lat = self.lat
            self.last_track_lon = self.lon
            return
        # Only append if moved more than ~2m
        dlat = (self.lat - self.last_track_lat) * 111320
        dlon = (self.lon - self.last_track_lon) * 111320 * math.cos(math.radians(self.lat))
        if math.sqrt(dlat**2 + dlon**2) > 2.0:
            self.track.append({"lat": self.lat, "lon": self.lon})
            self.last_track_lat = self.lat
            self.last_track_lon = self.lon


def gps_fix_label(fix_type: int) -> str:
    if fix_type >= 3:
        return "ok"
    if fix_type == 2:
        return "degraded"
    return "lost"


async def mavlink_reader(state: BridgeState, broadcast):
    """Connect to SITL and feed state from MAVLink messages."""
    loop = asyncio.get_event_loop()

    def connect_once():
        mav = mavutil.mavlink_connection(
            f"tcp:{SITL_HOST}:{SITL_PORT}",
            autoreconnect=True,
        )
        # ArduPlane SITL waits for SYSTEM_TIME to set its internal clock bits before
        # sending heartbeats. Without MAVProxy, nothing sends this — so we do it here.
        mav.mav.system_time_send(int(time.time() * 1e6), 0)
        mav.wait_heartbeat(timeout=10)
        return mav

    # Retry until SITL is up — bridge starts before or alongside SITL.
    mav = None
    while mav is None:
        print(f"[bridge] Connecting to SITL at {SITL_HOST}:{SITL_PORT}...")
        try:
            mav = await loop.run_in_executor(None, connect_once)
        except Exception as e:
            print(f"[bridge] SITL not ready ({e}) — retrying in 1s")
            await asyncio.sleep(1)
    print("[bridge] Heartbeat received — SITL connected")
    state.connected = True
    state.last_heartbeat_ts = time.time()
    state.mav = mav  # expose to WebSocket handler for outgoing commands

    while True:
        msg = await loop.run_in_executor(None, lambda: mav.recv_match(blocking=True, timeout=1.0))
        if msg is None:
            # Check heartbeat timeout
            if time.time() - state.last_heartbeat_ts > 5:
                state.connected = False
                await broadcast(state.to_json())
            continue

        t = msg.get_type()

        if t == "HEARTBEAT":
            state.last_heartbeat_ts = time.time()
            state.connected = True
            custom_mode = msg.custom_mode
            state.mode = PLANE_MODES.get(custom_mode, f"Mode {custom_mode}")

        elif t == "GLOBAL_POSITION_INT":
            state.lat = msg.lat / 1e7
            state.lon = msg.lon / 1e7
            state.alt_agl_m = msg.relative_alt / 1000.0
            state.update_track()

        elif t == "VFR_HUD":
            state.ground_speed_mps = msg.groundspeed
            state.heading_deg = msg.heading
            if state.alt_agl_m == 0.0:
                state.alt_agl_m = msg.alt

        elif t == "GPS_RAW_INT":
            state.gps_fix = gps_fix_label(msg.fix_type)
            state.hdop = msg.eph / 100.0 if msg.eph != 65535 else 99.9
            state.accuracy_m = state.hdop * 1.5

        elif t in ("SYS_STATUS", "BATTERY_STATUS"):
            if t == "SYS_STATUS":
                pct = msg.battery_remaining
                if 0 <= pct <= 100:
                    state.battery_pct = pct
            else:
                pct = msg.battery_remaining
                if 0 <= pct <= 100:
                    state.battery_pct = pct

        elif t in ("MISSION_REQUEST_INT", "MISSION_REQUEST"):
            # ArduPilot is requesting the next waypoint during upload handshake.
            if state.upload_pending is not None:
                seq = msg.seq
                wps = state.upload_pending
                if 0 <= seq < len(wps):
                    wp = wps[seq]
                    _seq, _wp = seq, wp
                    wp_cmd = _wp.get("cmd", "WAYPOINT")
                    if wp_cmd == "TAKEOFF":
                        cmd_code = mavutil.mavlink.MAV_CMD_NAV_TAKEOFF
                    elif wp_cmd == "RTL":
                        cmd_code = mavutil.mavlink.MAV_CMD_NAV_RETURN_TO_LAUNCH
                    else:
                        cmd_code = mavutil.mavlink.MAV_CMD_NAV_WAYPOINT
                    # TAKEOFF param1 = minimum pitch (degrees).
                    p1 = 15.0 if wp_cmd == "TAKEOFF" else 0.0
                    await loop.run_in_executor(None, lambda: mav.mav.mission_item_int_send(
                        1, 1,  # target sys/comp
                        _seq,
                        mavutil.mavlink.MAV_FRAME_GLOBAL_RELATIVE_ALT_INT,
                        cmd_code,
                        0,    # current (0 = not current; AUTO mode starts it)
                        1,    # autocontinue
                        p1, 0.0, 0.0, 0.0,  # pitch/hold, accept-r, pass-r, yaw (0 = don't change)
                        int(_wp["lat"] * 1e7),
                        int(_wp["lon"] * 1e7),
                        float(_wp.get("alt", 100)),
                        0,    # mission_type = main mission
                    ))
            continue  # skip telemetry broadcast

        elif t == "MISSION_ACK":
            if state.upload_pending is not None:
                success = (msg.type == 0)  # MAV_MISSION_ACCEPTED = 0
                state.upload_pending = None
                if success:
                    # Arm vehicle (force-arm magic number 21196 bypasses SITL pre-arm checks).
                    await loop.run_in_executor(None, lambda: mav.mav.command_long_send(
                        1, 1,
                        mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM,
                        0,       # confirmation
                        1.0,     # param1: arm
                        21196.0, # param2: force arm
                        0, 0, 0, 0, 0,
                    ))
                    await asyncio.sleep(0.3)
                    # Set AUTO mode (10) — ArduPlane starts the route immediately.
                    await loop.run_in_executor(None, lambda: mav.mav.set_mode_send(
                        1, mavutil.mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, 10
                    ))
                    print("[bridge] Mission uploaded — armed and AUTO mode set")
                else:
                    print(f"[bridge] Mission upload failed: ACK type {msg.type}")
                await broadcast({"type": "mission_ack", "success": success, "errorCode": msg.type})
            continue  # skip telemetry broadcast

        else:
            continue

        await broadcast(state.to_json())


async def run_server():
    state = BridgeState()
    clients: set = set()
    _mock_task: asyncio.Task | None = None

    async def broadcast(payload: dict):
        if not clients:
            return
        msg = json.dumps(payload)
        await asyncio.gather(*[c.send(msg) for c in list(clients)], return_exceptions=True)

    async def run_mock_mission():
        nonlocal _mock_task
        state.mock_active = True
        state.connected = True
        state.gps_fix = "ok"
        state.hdop = 0.8
        state.accuracy_m = 1.5
        state.alt_agl_m = ALTITUDE_M
        state.ground_speed_mps = SPEED_MPS
        state.mode = "Auto"
        print("[bridge] Mock mission started")
        try:
            for i in range(len(WAYPOINTS) - 1):
                a, b = WAYPOINTS[i], WAYPOINTS[i + 1]
                dist = segment_m(a, b)
                steps = max(2, int(dist / SPEED_MPS / 0.5))
                hdg = mock_bearing(a, b)
                for step in range(steps + 1):
                    t = step / steps
                    state.lat = a[0] + (b[0] - a[0]) * t
                    state.lon = a[1] + (b[1] - a[1]) * t
                    state.heading_deg = hdg
                    state.last_heartbeat_ts = time.time()
                    state.update_track()
                    await broadcast(state.to_json())
                    await asyncio.sleep(0.5)
        except asyncio.CancelledError:
            print("[bridge] Mock mission cancelled")
        finally:
            state.mock_active = False
            state.mode = "Manual"
            state.ground_speed_mps = 0.0
            _mock_task = None
            await broadcast(state.to_json())
            print("[bridge] Mock mission ended")

    async def handler(ws):
        nonlocal _mock_task
        clients.add(ws)
        loop = asyncio.get_event_loop()
        print(f"[bridge] GCS connected ({len(clients)} clients)")
        try:
            await ws.send(json.dumps(state.to_json()))
            async for raw in ws:
                try:
                    cmd = json.loads(raw)
                except Exception:
                    continue

                cmd_type = cmd.get("type")

                if cmd_type == "upload_mission":
                    waypoints = cmd.get("waypoints", [])
                    if not state.mav:
                        await ws.send(json.dumps({"type": "mission_ack", "success": False, "errorCode": -1}))
                        continue
                    if not waypoints:
                        continue
                    # Seq 0 = home (AGL 0).
                    # Seq 1 = TAKEOFF to 50 m AGL — fixed-wing must have this before NAV_WAYPOINT items.
                    # Seq 2..N = user waypoints at 100 m AGL.
                    # Seq N+1 = RETURN_TO_LAUNCH so ArduPilot RTLs when done instead of loitering.
                    home_wp = {"lat": state.lat, "lon": state.lon, "alt": 0.0}
                    takeoff_wp = {"lat": state.lat, "lon": state.lon, "alt": 50.0, "cmd": "TAKEOFF"}
                    user_wps = [{"lat": w["lat"], "lon": w["lon"], "alt": float(w.get("alt", 100))} for w in waypoints]
                    rtl_wp = {"lat": 0.0, "lon": 0.0, "alt": 0.0, "cmd": "RTL"}
                    state.upload_pending = [home_wp, takeoff_wp] + user_wps + [rtl_wp]
                    count = len(state.upload_pending)
                    mav_conn = state.mav
                    await loop.run_in_executor(None, lambda: mav_conn.mav.mission_count_send(1, 1, count, 0))
                    print(f"[bridge] Mission upload started — {count} items (home + takeoff + {len(user_wps)} waypoints + RTL)")
                    await broadcast({"type": "upload_started"})

                elif cmd_type == "stop_mission":
                    if state.mav:
                        mav_conn = state.mav
                        # RTL mode = 11 for ArduPlane
                        await loop.run_in_executor(None, lambda: mav_conn.mav.set_mode_send(
                            1, mavutil.mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, 11
                        ))
                        print("[bridge] RTL command sent")
                    if _mock_task and not _mock_task.done():
                        _mock_task.cancel()
                    state.mock_active = False
                    await broadcast(state.to_json())

                elif cmd_type == "execute_mock" and not state.mock_active:
                    _mock_task = asyncio.create_task(run_mock_mission())

                elif cmd_type == "stop_mock":
                    if _mock_task and not _mock_task.done():
                        _mock_task.cancel()
                    state.mock_active = False
                    await broadcast(state.to_json())

        finally:
            clients.discard(ws)
            print(f"[bridge] GCS disconnected ({len(clients)} clients)")

    async def heartbeat_tick():
        """Broadcast current state every second so the GCS always gets a fresh
        link-quality assessment, even when SITL sends no new messages."""
        while True:
            await asyncio.sleep(1.0)
            await broadcast(state.to_json())

    print(f"[bridge] WebSocket server on ws://{WS_HOST}:{WS_PORT}")
    async with websockets.server.serve(handler, WS_HOST, WS_PORT):
        await asyncio.gather(
            mavlink_reader(state, broadcast),
            heartbeat_tick(),
        )


if __name__ == "__main__":
    asyncio.run(run_server())
