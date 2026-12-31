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
import os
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
MODE_AUTO, MODE_RTL = 10, 11

# ── Flight profile (temporary values, tune here) ─────────────────────────────
# Mission altitude for waypoints that don't specify one, and the takeoff climb.
DEFAULT_ALT_M = 30.0
TAKEOFF_ALT_M = 30.0
# Climb angle during takeoff. Gazebo's Zephyr starts nose-up and needs a steep climb-out
# (sim/sitl_common.sh sets this); 15 degrees suits a runway or hand launch.
TAKEOFF_PITCH_DEG = float(os.environ.get("SCOUT_TAKEOFF_PITCH_DEG", "15"))
CRUISE_MPS = 15.0           # nominal search ground speed (RGB camera study: 12.5 to 20 m/s)
TURN_RADIUS_M = 40.0        # target minimum turn radius
# A coordinated turn of radius r at speed v needs bank = atan(v² / (g·r)).
# At 15 m/s and 40 m that is about 30°, well inside ArduPlane's default 45° bank limit.
BANK_FOR_TURN_DEG = math.degrees(math.atan(CRUISE_MPS**2 / (9.81 * TURN_RADIUS_M)))
# Landing: every mission ends with a landing at home (the takeoff/landing point).
# The aircraft flies to an approach point LAND_APPROACH_M from home, then glides in.
LAND_APPROACH_M = 600.0
LAND_APPROACH_FROM_DEG = 180.0   # approach from the south (lands heading north)
LAND_APPROACH_ALT_M = 30.0
# Battery reserve: at or below this the mission stops and the aircraft returns and lands.
BATTERY_RTL_PCT = int(os.environ.get("SCOUT_BATTERY_RTL_PCT", "25"))
BATT_CAPACITY_MAH = 3300.0
# ArduPlane parameters pushed to the vehicle on every (re)connect.
VEHICLE_PARAMS = {
    "AIRSPEED_CRUISE": CRUISE_MPS,
    "AIRSPEED_MAX": CRUISE_MPS + 6,           # must stay above cruise
    "ROLL_LIMIT_DEG": max(45.0, math.ceil(BANK_FOR_TURN_DEG) + 2),  # keep the default 45° as margin
    "WP_RADIUS": 10.0,                         # m: waypoint counts as reached within this
    "WP_LOITER_RAD": TURN_RADIUS_M,            # m: loiter/RTL circle
    "RTL_ALTITUDE": 30.0,                      # m AGL
    "TKOFF_ALT": TAKEOFF_ALT_M,
    # RTL never loiters: it goes straight to the mission's landing sequence at home.
    "RTL_AUTOLAND": 2,
    # Autopilot-side battery failsafe (works even if the GCS link is lost): RTL → land.
    "BATT_CAPACITY": BATT_CAPACITY_MAH,
    "BATT_LOW_MAH": BATT_CAPACITY_MAH * BATTERY_RTL_PCT / 100,
    "BATT_FS_LOW_ACT": 1,
    "TECS_LAND_ARSPD": CRUISE_MPS - 2,         # m/s on final approach, below cruise
}

FIRST_USER_SEQ = 2          # seq 0 = home, seq 1 = takeoff
MAX_WAYPOINTS = 200
UPLOAD_TIMEOUT_S = 10.0     # MISSION_COUNT sent → MISSION_ACK
START_TIMEOUT_S = 10.0      # MISSION_ACK → armed and in AUTO
AIRBORNE_ALT_M = 5.0
HEARTBEAT_TIMEOUT_S = 5.0


def parse_waypoints(raw) -> list:
    """Validate GCS waypoints. Raises ValueError(reason) on bad input."""
    if not isinstance(raw, list) or not raw:
        raise ValueError("no_waypoints")
    if len(raw) > MAX_WAYPOINTS:
        raise ValueError("too_many_waypoints")
    out = []
    for w in raw:
        try:
            lat, lon = float(w["lat"]), float(w["lon"])
            alt = float(w.get("alt", DEFAULT_ALT_M))
        except (KeyError, TypeError, ValueError):
            raise ValueError("invalid_waypoint")
        if not all(math.isfinite(v) for v in (lat, lon, alt)):
            raise ValueError("invalid_waypoint")
        if not (-90 <= lat <= 90 and -180 <= lon <= 180) or (lat == 0 and lon == 0):
            raise ValueError("invalid_waypoint")
        if not (10 <= alt <= 400):
            raise ValueError("invalid_altitude")
        out.append({"lat": lat, "lon": lon, "alt": alt})
    return out


def landing_sequence(home: dict) -> list:
    """DO_LAND_START + approach waypoint + NAV_LAND at home. RTL (RTL_AUTOLAND=2),
    the battery failsafe, and the end of every mission all land here."""
    b = math.radians(LAND_APPROACH_FROM_DEG)
    dn = LAND_APPROACH_M * math.cos(b)
    de = LAND_APPROACH_M * math.sin(b)
    approach = {
        "lat": home["lat"] + dn / 111_195,
        "lon": home["lon"] + de / (111_195 * math.cos(math.radians(home["lat"]))),
    }
    return [
        {**approach, "alt": LAND_APPROACH_ALT_M, "cmd": "LAND_START"},
        {**approach, "alt": LAND_APPROACH_ALT_M},
        {"lat": home["lat"], "lon": home["lon"], "alt": 0.0, "cmd": "LAND"},
    ]


class BridgeState:
    def __init__(self):
        self.connected = False
        self.battery_pct = 0
        self.battery_voltage = 0.0
        self.gps_fix = "lost"       # 'ok' | 'degraded' | 'lost'
        # The EKF is using GPS for position. A GPS fix arrives seconds earlier; arming before
        # this lets the estimate jump mid-climb (seen in SITL: throttle cut, crash).
        self.nav_ready = False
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
        self.upload_started_ts = 0.0
        self.armed = False
        # Start sequence after a successful upload: {"stage": "arming"|"mode", "ts": float}
        self.start: dict | None = None
        # Mission progress (MAVLink seq numbers; user waypoints start at seq 2)
        self.mission_total = 0
        self.mission_current = 0
        self.mission_active = False
        self.user_count = 0          # user waypoints in the uploaded mission
        self.landing = False         # search finished or aborted; aircraft heading home to land
        self.battery_rtl_sent = False
        # Home (takeoff/landing/RTL point), from HOME_POSITION
        self.home: dict | None = None      # {"lat", "lon", "altAmslM"}
        self.home_pending = False

    def mission_json(self):
        if self.user_count == 0:
            return None
        waypoints = self.user_count
        current = min(max(self.mission_current - FIRST_USER_SEQ + 1, 0), waypoints)
        return {"active": self.mission_active, "waypoint": current, "waypoints": waypoints,
                "landing": self.landing}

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
            "mission": self.mission_json(),
            "home": {"lat": self.home["lat"], "lon": self.home["lon"]} if self.home else None,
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

    async def session(mav):
        async def send(fn):
            await loop.run_in_executor(None, fn)

        async def set_mode(mode: int):
            await send(lambda: mav.mav.set_mode_send(1, mavutil.mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, mode))

        async def fail(reason: str, code: int = -1):
            state.upload_pending = None
            state.start = None
            print(f"[bridge] Mission start failed: {reason} (code {code})")
            await broadcast({"type": "mission_ack", "success": False, "errorCode": code, "reason": reason})

        while True:
            # Timeouts for the upload handshake and the arm/AUTO start sequence.
            now = time.time()
            if state.upload_pending is not None and now - state.upload_started_ts > UPLOAD_TIMEOUT_S:
                await fail("upload_timeout", -2)
            if state.start is not None and now - state.start["ts"] > START_TIMEOUT_S:
                await fail(f"start_timeout_{state.start['stage']}", -3)

            msg = await loop.run_in_executor(None, lambda: mav.recv_match(blocking=True, timeout=1.0))
            if msg is None:
                # No heartbeat for 5 s → treat the link as dropped and reconnect.
                if time.time() - state.last_heartbeat_ts > HEARTBEAT_TIMEOUT_S:
                    raise EOFError("heartbeat timeout")
                continue

            t = msg.get_type()

            if t == "HEARTBEAT":
                if msg.get_srcSystem() != 1 or msg.type == mavutil.mavlink.MAV_TYPE_GCS:
                    continue
                state.last_heartbeat_ts = time.time()
                state.connected = True
                custom_mode = msg.custom_mode
                state.mode = PLANE_MODES.get(custom_mode, f"Mode {custom_mode}")
                was_armed = state.armed
                state.armed = bool(msg.base_mode & mavutil.mavlink.MAV_MODE_FLAG_SAFETY_ARMED)
                if was_armed and not state.armed and state.landing:
                    state.landing = False
                    state.battery_rtl_sent = False
                    print("[bridge] Landed and disarmed")
                    await broadcast({"type": "landed",
                                     "home": {"lat": state.home["lat"], "lon": state.home["lon"]} if state.home else None,
                                     "position": {"lat": state.lat, "lon": state.lon}})
                if state.start and state.start["stage"] == "mode" and state.armed and custom_mode == MODE_AUTO:
                    state.start = None
                    state.mission_active = True
                    print("[bridge] Mission started: armed and in AUTO")
                    await broadcast({"type": "mission_ack", "success": True, "errorCode": 0})

            elif t == "COMMAND_ACK":
                if (msg.command == mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM
                        and state.start and state.start["stage"] == "arming"):
                    if msg.result == mavutil.mavlink.MAV_RESULT_ACCEPTED:
                        state.start = {"stage": "mode", "ts": time.time()}
                        await set_mode(MODE_AUTO)
                    else:
                        await fail("arm_rejected", msg.result)
                elif msg.command == mavutil.mavlink.MAV_CMD_DO_SET_HOME and state.home_pending:
                    state.home_pending = False
                    ok = msg.result == mavutil.mavlink.MAV_RESULT_ACCEPTED
                    print(f"[bridge] Set home {'accepted' if ok else f'rejected ({msg.result})'}")
                    if ok:  # ask for the new home straight away rather than waiting a second
                        await send(lambda: mav.mav.command_long_send(
                            1, 1, mavutil.mavlink.MAV_CMD_REQUEST_MESSAGE, 0,
                            mavutil.mavlink.MAVLINK_MSG_ID_HOME_POSITION, 0, 0, 0, 0, 0, 0))
                    await broadcast({"type": "home_ack", "success": ok, "errorCode": msg.result})
                continue

            elif t == "HOME_POSITION":
                state.home = {"lat": msg.latitude / 1e7, "lon": msg.longitude / 1e7,
                              "altAmslM": msg.altitude / 1000.0}

            elif t == "MISSION_CURRENT":
                state.mission_current = msg.seq

            elif t == "MISSION_ITEM_REACHED":
                last_user_seq = FIRST_USER_SEQ + state.user_count - 1
                if state.mission_active and msg.seq >= last_user_seq:
                    state.mission_active = False
                    state.landing = True
                    state.mission_current = last_user_seq
                    print("[bridge] Search complete, landing at home")
                    await broadcast({"type": "mission_complete"})

            elif t == "GLOBAL_POSITION_INT":
                state.lat = msg.lat / 1e7
                state.lon = msg.lon / 1e7
                state.alt_agl_m = msg.relative_alt / 1000.0
                state.update_track()

            elif t == "VFR_HUD":
                state.ground_speed_mps = msg.groundspeed
                state.heading_deg = msg.heading

            elif t == "EKF_STATUS_REPORT":
                need = (mavutil.mavlink.EKF_ATTITUDE | mavutil.mavlink.EKF_VELOCITY_HORIZ
                        | mavutil.mavlink.EKF_POS_HORIZ_ABS)
                state.nav_ready = (msg.flags & need) == need and not msg.flags & mavutil.mavlink.EKF_CONST_POS_MODE
                continue  # no telemetry change for the GCS

            elif t == "GPS_RAW_INT":
                state.gps_fix = gps_fix_label(msg.fix_type)
                state.hdop = msg.eph / 100.0 if msg.eph != 65535 else 99.9
                state.accuracy_m = state.hdop * 1.5

            elif t in ("SYS_STATUS", "BATTERY_STATUS"):
                pct = msg.battery_remaining
                if 0 <= pct <= 100:
                    state.battery_pct = pct
                # Battery reserve: stop the search and land at home (bridge-side; the
                # autopilot's BATT_LOW_MAH failsafe does the same if the link is down).
                if (0 <= pct <= BATTERY_RTL_PCT and state.armed and not state.battery_rtl_sent
                        and (state.mission_active or state.start is not None)):
                    state.battery_rtl_sent = True
                    state.mission_active = False
                    state.start = None
                    state.landing = True
                    await set_mode(MODE_RTL)
                    print(f"[bridge] Battery {pct}% <= {BATTERY_RTL_PCT}%, mission stopped, returning to land")
                    await broadcast({"type": "battery_rtl", "batteryPct": pct, "thresholdPct": BATTERY_RTL_PCT})

            elif t in ("MISSION_REQUEST_INT", "MISSION_REQUEST"):
                # ArduPilot is requesting the next waypoint during upload handshake.
                if state.upload_pending is not None:
                    seq = msg.seq
                    wps = state.upload_pending
                    if 0 <= seq < len(wps):
                        wp = wps[seq]
                        _seq, _wp = seq, wp
                        wp_cmd = _wp.get("cmd", "WAYPOINT")
                        cmd_code = {
                            "TAKEOFF": mavutil.mavlink.MAV_CMD_NAV_TAKEOFF,
                            "LAND_START": mavutil.mavlink.MAV_CMD_DO_LAND_START,
                            "LAND": mavutil.mavlink.MAV_CMD_NAV_LAND,
                        }.get(wp_cmd, mavutil.mavlink.MAV_CMD_NAV_WAYPOINT)
                        # TAKEOFF param1 = minimum pitch (degrees).
                        p1 = TAKEOFF_PITCH_DEG if wp_cmd == "TAKEOFF" else 0.0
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
                    if msg.type != mavutil.mavlink.MAV_MISSION_ACCEPTED:
                        await fail("mission_rejected", msg.type)
                        continue
                    state.mission_total = len(state.upload_pending)
                    state.upload_pending = None
                    state.mission_active = False
                    state.landing = False
                    state.battery_rtl_sent = False
                    # Airborne (e.g. re-plan mid-flight): skip the takeoff item.
                    airborne = state.armed and state.alt_agl_m > AIRBORNE_ALT_M
                    first_seq = FIRST_USER_SEQ if airborne else 1
                    state.mission_current = first_seq
                    await send(lambda: mav.mav.mission_set_current_send(1, 1, first_seq))
                    print(f"[bridge] Mission accepted ({state.mission_total} items), starting at seq {first_seq}")
                    if state.armed:
                        state.start = {"stage": "mode", "ts": time.time()}
                        await set_mode(MODE_AUTO)
                    else:
                        state.start = {"stage": "arming", "ts": time.time()}
                        # Force-arm (21196) bypasses SITL pre-arm checks.
                        await send(lambda: mav.mav.command_long_send(
                            1, 1, mavutil.mavlink.MAV_CMD_COMPONENT_ARM_DISARM, 0,
                            1.0, 21196.0, 0, 0, 0, 0, 0,
                        ))
                continue  # skip telemetry broadcast

            else:
                continue

            await broadcast(state.to_json())

    def connect_once():
        mav = mavutil.mavlink_connection(f"tcp:{SITL_HOST}:{SITL_PORT}")
        # ArduPlane SITL waits for SYSTEM_TIME to set its internal clock bits before
        # sending heartbeats. Without MAVProxy, nothing sends this, so we do it here.
        mav.mav.system_time_send(int(time.time() * 1e6), 0)
        if mav.wait_heartbeat(timeout=10) is None:
            mav.close()
            raise TimeoutError("no heartbeat")
        return mav

    # Connect, run until the link drops, then reconnect, forever.
    # SITL may start after the bridge, or be restarted mid-session.
    while True:
        print(f"[bridge] Connecting to SITL at {SITL_HOST}:{SITL_PORT}...")
        try:
            mav = await loop.run_in_executor(None, connect_once)
        except Exception as e:
            print(f"[bridge] SITL not ready ({e}), retrying in 1s")
            await asyncio.sleep(1)
            continue
        print("[bridge] Heartbeat received, SITL connected")
        for name, value in VEHICLE_PARAMS.items():
            mav.mav.param_set_send(1, 1, name.encode(), float(value),
                                   mavutil.mavlink.MAV_PARAM_TYPE_REAL32)
        print(f"[bridge] Flight profile sent: {VEHICLE_PARAMS}")
        # Stream HOME_POSITION at 1 Hz so the GCS can show the takeoff/landing point.
        mav.mav.command_long_send(1, 1, mavutil.mavlink.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                                  mavutil.mavlink.MAVLINK_MSG_ID_HOME_POSITION, 1_000_000, 0, 0, 0, 0, 0)
        # And EKF status, so missions only start once the position estimate uses GPS.
        mav.mav.command_long_send(1, 1, mavutil.mavlink.MAV_CMD_SET_MESSAGE_INTERVAL, 0,
                                  mavutil.mavlink.MAVLINK_MSG_ID_EKF_STATUS_REPORT, 1_000_000, 0, 0, 0, 0, 0)
        state.connected = True
        state.last_heartbeat_ts = time.time()
        state.mav = mav  # expose to WebSocket handler for outgoing commands
        try:
            await session(mav)
        except (OSError, EOFError) as e:
            print(f"[bridge] SITL link dropped ({e!r}), reconnecting")
        finally:
            state.mav = None
            state.connected = False
            # Vehicle state may not survive a reconnect (e.g. SITL restarted): drop it until re-reported.
            state.home = None
            state.home_pending = False
            state.nav_ready = False
            state.armed = False
            state.track = []
            state.mission_total = 0
            state.mission_current = 0
            state.mission_active = False
            state.user_count = 0
            state.landing = False
            state.battery_rtl_sent = False
            if state.upload_pending is not None or state.start is not None:
                state.upload_pending = None
                state.start = None
                await broadcast({"type": "mission_ack", "success": False,
                                 "errorCode": -4, "reason": "link_lost"})
            await broadcast(state.to_json())
            try:
                mav.close()
            except Exception:
                pass
        await asyncio.sleep(1)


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
        state.nav_ready = True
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

                if not isinstance(cmd, dict):
                    continue
                cmd_type = cmd.get("type")

                if cmd_type == "upload_mission":
                    async def reject(reason: str):
                        print(f"[bridge] Upload rejected: {reason}")
                        await ws.send(json.dumps({"type": "mission_ack", "success": False,
                                                  "errorCode": -1, "reason": reason}))
                    if not state.mav or not state.connected:
                        await reject("not_connected")
                        continue
                    if state.upload_pending is not None or state.start is not None:
                        await reject("busy")
                        continue
                    if state.gps_fix != "ok" or (state.lat == 0.0 and state.lon == 0.0):
                        await reject("no_gps")
                        continue
                    if not state.home:
                        await reject("no_home")
                        continue
                    if not state.nav_ready and not state.armed:
                        await reject("position_not_ready")
                        continue
                    if state.battery_pct <= BATTERY_RTL_PCT:
                        await reject("battery_low")
                        continue
                    try:
                        user_wps = parse_waypoints(cmd.get("waypoints"))
                    except ValueError as e:
                        await reject(str(e))
                        continue
                    # Seq 0 = home (AGL 0).
                    # Seq 1 = TAKEOFF to TAKEOFF_ALT_M; fixed-wing must have this before NAV_WAYPOINT items.
                    # Seq 2+ = user waypoints (default DEFAULT_ALT_M AGL).
                    home_wp = {"lat": state.lat, "lon": state.lon, "alt": 0.0}
                    takeoff_wp = {"lat": state.lat, "lon": state.lon, "alt": TAKEOFF_ALT_M, "cmd": "TAKEOFF"}
                    state.upload_pending = [home_wp, takeoff_wp] + user_wps + landing_sequence(state.home)
                    state.user_count = len(user_wps)
                    state.upload_started_ts = time.time()
                    count = len(state.upload_pending)
                    mav_conn = state.mav
                    await loop.run_in_executor(None, lambda: mav_conn.mav.mission_count_send(1, 1, count, 0))
                    print(f"[bridge] Mission upload started, {count} items (home + takeoff + "
                          f"{len(user_wps)} waypoints + landing at home)")
                    await broadcast({"type": "upload_started"})

                elif cmd_type == "set_home":
                    async def home_reject(reason: str):
                        await ws.send(json.dumps({"type": "home_ack", "success": False,
                                                  "errorCode": -1, "reason": reason}))
                    if not state.mav or not state.connected:
                        await home_reject("not_connected"); continue
                    if state.armed:
                        # The landing approach is part of the uploaded mission; moving home
                        # mid-flight would land somewhere else.
                        await home_reject("armed"); continue
                    try:
                        (pt,) = parse_waypoints([{"lat": cmd.get("lat"), "lon": cmd.get("lon")}])
                    except ValueError:
                        await home_reject("invalid_position"); continue
                    alt_amsl = state.home["altAmslM"] if state.home else 0.0
                    state.home_pending = True
                    mav_conn = state.mav
                    await loop.run_in_executor(None, lambda: mav_conn.mav.command_long_send(
                        1, 1, mavutil.mavlink.MAV_CMD_DO_SET_HOME, 0,
                        0,  # param1: 0 = use the given location
                        0, 0, 0, pt["lat"], pt["lon"], alt_amsl))
                    print(f"[bridge] Set home requested: {pt['lat']:.6f}, {pt['lon']:.6f}")

                elif cmd_type == "stop_mission":
                    state.mission_active = False
                    state.start = None
                    state.upload_pending = None
                    # RTL flies the mission's landing sequence (RTL_AUTOLAND=2); report it like a finished search.
                    state.landing = state.armed
                    if state.mav:
                        mav_conn = state.mav
                        await loop.run_in_executor(None, lambda: mav_conn.mav.set_mode_send(
                            1, mavutil.mavlink.MAV_MODE_FLAG_CUSTOM_MODE_ENABLED, MODE_RTL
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
