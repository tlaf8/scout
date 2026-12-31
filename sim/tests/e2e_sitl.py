#!/usr/bin/env python3
"""End-to-end checks of the MAVLink bridge against a running ArduPlane SITL.

Needs SITL + bridge running (bash sim/launch.sh), or use sim/tests/run_e2e.sh,
which starts everything headless, runs these and shuts down.
Talks to the bridge exactly like the GCS does, over ws://localhost:8765.

    python3 sim/tests/e2e_sitl.py               # all flight scenarios
    python3 sim/tests/e2e_sitl.py validation    # one scenario by name
    python3 sim/tests/e2e_sitl.py disconnected  # only while SITL is stopped
"""
import asyncio
import json
import sys
import time

import websockets

WS_URL = "ws://localhost:8765"
HOME = (51.113, -114.11)
D_LAT, D_LON = 0.0027, 0.0043  # ~300 m each


def wp(n_lat: float, n_lon: float) -> dict:
    return {"lat": HOME[0] + n_lat * D_LAT, "lon": HOME[1] + n_lon * D_LON}


class Client:
    def __init__(self, ws):
        self.ws = ws
        self.msgs: list[dict] = []
        self.latest: dict = {}
        self._task = asyncio.create_task(self._read())

    async def _read(self):
        async for raw in self.ws:
            m = json.loads(raw)
            if "type" in m:
                self.msgs.append(m)
            else:
                self.latest = m

    def uav(self) -> dict:
        return self.latest.get("uav", {})

    async def send(self, obj):
        await self.ws.send(obj if isinstance(obj, str) else json.dumps(obj))

    async def wait(self, pred, timeout: float, what: str):
        end = time.time() + timeout
        while time.time() < end:
            hit = pred()
            if hit:
                return hit
            await asyncio.sleep(0.2)
        raise AssertionError(f"timed out after {timeout:.0f}s waiting for {what} "
                             f"(mode={self.uav().get('mode')} mission={self.latest.get('mission')})")

    def take(self, type_: str):
        for i, m in enumerate(self.msgs):
            if m["type"] == type_:
                return self.msgs.pop(i)
        return None

    async def ack(self, timeout: float = 25):
        return await self.wait(lambda: self.take("mission_ack"), timeout, "mission_ack")

    async def upload(self, waypoints, timeout: float = 25) -> dict:
        self.msgs.clear()
        await self.send({"type": "upload_mission", "waypoints": waypoints})
        return await self.ack(timeout)


def dist_m(a: dict, b: dict) -> float:
    import math
    dy = (a["lat"] - b["lat"]) * 111320
    dx = (a["lon"] - b["lon"]) * 111320 * math.cos(math.radians(a["lat"]))
    return math.hypot(dx, dy)


def near_last(c: "Client", wps: list, limit: float = 250):
    d = dist_m(c.uav()["position"], wps[-1])
    check(d < limit, f"completion reported near the last waypoint ({d:.0f} m away)")


def check(cond, msg):
    if not cond:
        raise AssertionError(msg)
    print(f"    ✓ {msg}")


LANDED_TIMEOUT_S = 300   # search end -> approach point 600 m south of home -> touchdown -> disarm


async def wait_landed(c: Client, timeout: float = LANDED_TIMEOUT_S):
    """Landing sequence runs to touchdown: 'landed' event, disarmed, near home."""
    landed = await c.wait(lambda: c.take("landed"), timeout, "landed")
    check(c.uav().get("altitudeAglM", 99) < 3, f"on the ground ({c.uav().get('altitudeAglM')} m AGL)")
    home = c.latest.get("home")
    if home:
        d = dist_m(landed["position"], home)
        check(d < 150, f"landed near home ({d:.0f} m away)")


async def wait_ready(c: Client):
    """Uploads are only checked once SITL has GPS lock and a home position."""
    await c.wait(lambda: c.uav().get("connected") and c.uav().get("gps", {}).get("fix") == "ok"
                 and c.latest.get("home"), 120, "connected with GPS fix and home")
    # The bridge refuses missions until the EKF uses GPS; an empty upload changes nothing and
    # is refused as no_waypoints only once it is ready.
    end = time.time() + 60
    while (await c.upload([], timeout=5)).get("reason") == "position_not_ready":
        if time.time() > end:
            raise AssertionError("EKF never became ready (position_not_ready for 60 s)")
        await asyncio.sleep(1)


async def ensure_idle(c: Client):
    """Each flight scenario starts on the ground with nothing running."""
    await wait_ready(c)
    if c.uav().get("altitudeAglM", 0) > 3 or (c.latest.get("mission") or {}).get("active"):
        c.msgs.clear()
        await c.send({"type": "stop_mission"})
        await c.wait(lambda: c.take("landed"), LANDED_TIMEOUT_S, "landed before next scenario")
    c.msgs.clear()


# ── Scenarios ────────────────────────────────────────────────────────────────

async def validation(c: Client):
    """Bad input is rejected with a reason and never breaks the connection."""
    await wait_ready(c)
    cases = {
        "no_waypoints": [],
        "invalid_waypoint": [{"lat": 200, "lon": -114.1}],
        "invalid_waypoint ": [{"lat": 51.1}],                     # missing lon
        "invalid_waypoint  ": [{"lat": "abc", "lon": -114.1}],
        "invalid_waypoint   ": [{"lat": 0, "lon": 0}],
        "invalid_altitude": [{"lat": 51.11, "lon": -114.1, "alt": 2}],
        "too_many_waypoints": [wp(1, 1)] * 201,
    }
    for reason, wps in cases.items():
        a = await c.upload(wps, timeout=5)
        check(not a["success"] and a.get("reason") == reason.strip(), f"rejects {reason.strip()} ({str(wps)[:40]})")
    a = await c.upload(None, timeout=5)
    check(a.get("reason") == "no_waypoints", "rejects missing waypoints field")
    for junk in ["not json", "[1,2,3]", '{"type": "nope"}', '"str"']:
        await c.send(junk)
    await asyncio.sleep(1)
    check(not c._task.done(), "connection survives malformed messages")
    c.latest = {}
    await c.wait(lambda: c.latest, 3, "telemetry after junk")
    check(c.uav().get("connected") is True, "telemetry still flowing after junk")


async def full_mission(c: Client):
    """Take off, fly every waypoint, report completion, then land at home."""
    await ensure_idle(c)
    wps = [wp(1, 0), wp(1, 1), wp(0, 1)]
    a = await c.upload(wps)
    check(a["success"], f"mission accepted and started (ack={a})")
    check(c.uav().get("mode") == "Auto", "mode is Auto after ack")
    await c.wait(lambda: c.uav().get("altitudeAglM", 0) > 20, 90, "climb above 20 m")
    check(True, "took off and climbed above 20 m")
    m = await c.wait(lambda: c.latest.get("mission"), 5, "mission progress")
    check(m["waypoints"] == 3, f"progress reports 3 waypoints (got {m})")
    seen = set()
    async def progress():
        mm = c.latest.get("mission") or {}
        if mm.get("waypoint"):
            seen.add(mm["waypoint"])
        return c.take("mission_complete")
    end = time.time() + 240
    done = None
    while time.time() < end and not done:
        done = await progress()
        await asyncio.sleep(0.3)
    check(done is not None, "mission_complete received")
    near_last(c, wps)
    check({1, 2, 3} <= seen, f"progress passed through waypoints 1,2,3 (saw {sorted(seen)})")
    check(20 < c.uav().get("altitudeAglM", 0) < 45, f"flying near 30 m AGL ({c.uav().get('altitudeAglM')} m)")
    check((c.latest.get("mission") or {}).get("landing") is True, "mission reports landing after the search")
    check(c.uav().get("mode") == "Auto", "landing sequence flown in Auto")
    await wait_landed(c)


async def busy_and_replan(c: Client):
    """A second upload while one is starting is rejected; re-planning in the air skips takeoff."""
    await ensure_idle(c)
    await c.send({"type": "upload_mission", "waypoints": [wp(-1, 0), wp(-1, -1)]})
    await c.send({"type": "upload_mission", "waypoints": [wp(2, 2)]})
    first = await c.ack()
    second = await c.ack()
    acks = sorted([first, second], key=lambda a: a["success"])
    check(acks[0].get("reason") == "busy", f"concurrent upload rejected as busy ({acks[0]})")
    check(acks[1]["success"], "first upload still succeeds")
    await c.wait(lambda: c.uav().get("altitudeAglM", 0) > 20, 90, "climb above 20 m")
    new = [wp(0, -1), wp(1, -1)]
    a = await c.upload(new)
    check(a["success"], "re-upload during an active mission succeeds")
    m = await c.wait(lambda: c.latest.get("mission"), 5, "mission progress")
    check(m["waypoint"] == 1 and m["waypoints"] == 2, f"airborne re-plan skips takeoff, starts at waypoint 1 ({m})")
    await c.wait(lambda: c.take("mission_complete"), 200, "completion of the re-planned mission")
    check(True, "re-planned mission completes")
    near_last(c, new)
    await wait_landed(c)


async def stop_midway(c: Client):
    """Stop mid-mission: no completion reported, aircraft flies home and lands."""
    await ensure_idle(c)
    a = await c.upload([wp(2, 0), wp(2, 2), wp(0, 2)])
    check(a["success"], "mission started")
    await c.wait(lambda: c.uav().get("altitudeAglM", 0) > 20, 90, "climb above 20 m")
    await c.send({"type": "stop_mission"})
    await c.wait(lambda: (c.latest.get("mission") or {}).get("landing"), 6, "landing after stop")
    check(not c.latest["mission"]["active"], "mission marked inactive")
    await wait_landed(c)
    check(c.take("mission_complete") is None, "no mission_complete after a stop")


async def single_and_long(c: Client):
    """A 50-waypoint mission uploads and flies; re-planned to one waypoint, it completes and lands."""
    await ensure_idle(c)
    grid = [wp(i % 5, i // 5 - 5) for i in range(50)]
    a = await c.upload(grid, timeout=30)
    check(a["success"], "50-waypoint mission accepted")
    m = await c.wait(lambda: c.latest.get("mission"), 5, "mission progress")
    check(m["waypoints"] == 50, f"progress reports 50 waypoints ({m})")
    await c.wait(lambda: c.uav().get("altitudeAglM", 0) > 20, 90, "climb above 20 m")
    one = [wp(1, -1)]
    a = await c.upload(one)
    check(a["success"], "re-planned to a single waypoint")
    await c.wait(lambda: c.take("mission_complete"), 150, "single waypoint completion")
    check(True, "single-waypoint mission completes")
    near_last(c, one)
    await wait_landed(c)


async def disconnected(c: Client):
    """Run with SITL stopped: link shows lost and uploads are refused."""
    await c.wait(lambda: c.uav().get("connected") is False, 12, "connected=false")
    check(True, "bridge reports the vehicle as disconnected")
    check(c.uav()["link"]["quality"] == "lost", "link quality is 'lost'")
    a = await c.upload([wp(1, 1)], timeout=5)
    check(a.get("reason") == "not_connected", f"upload refused while disconnected ({a})")


FLIGHT = [validation, full_mission, stop_midway, busy_and_replan, single_and_long]
ALL = {f.__name__: f for f in FLIGHT + [disconnected]}


async def connect():
    """The bridge may still be starting; retry for a while."""
    for _ in range(30):
        try:
            return await websockets.connect(WS_URL, max_size=None)
        except OSError:
            await asyncio.sleep(1)
    raise SystemExit(f"bridge not reachable at {WS_URL}")


async def main(names):
    async with await connect() as ws:
        c = Client(ws)
        await c.wait(lambda: c.latest, 5, "first telemetry")
        failed = 0
        for name in names:
            print(f"\n▶ {name}: {ALL[name].__doc__.strip()}")
            t0 = time.time()
            try:
                await ALL[name](c)
                print(f"  PASS ({time.time() - t0:.0f}s)")
            except AssertionError as e:
                failed += 1
                print(f"  FAIL: {e}")
        print(f"\n{len(names) - failed}/{len(names)} scenarios passed")
        return failed


if __name__ == "__main__":
    if sys.argv[1:] == ["--list"]:
        print(" ".join(f.__name__ for f in FLIGHT))
        sys.exit(0)
    names = sys.argv[1:] or [f.__name__ for f in FLIGHT]
    sys.exit(1 if asyncio.run(main(names)) else 0)
