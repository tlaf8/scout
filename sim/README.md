# sim

ArduPlane SITL, the optional Gazebo 3D world, and the MAVLink-to-WebSocket bridge the GCS connects to.

## Setup

`ardupilot/` and `ardupilot_gazebo/` sit next to this repo (override with `ARDUPILOT_DIR` and `ARDUPILOT_GAZEBO_DIR` in `.env`).

```
cd ../ardupilot && ./waf configure --board sitl && ./waf plane
python3 -m venv .venv && .venv/bin/pip install -r ../scout/sim/requirements.txt
cmake --build ../ardupilot_gazebo/build          # Gazebo plugin (needs Gazebo Harmonic, `gz`)
```

## Run

```
bash sim/launch.sh                    # Gazebo Zephyr with 3D view
SITL_NO_GAZEBO=1 bash sim/launch.sh   # ArduPlane's built-in model, no 3D view
cd gcs && npm run dev                 # http://localhost:5173
```

Each process opens in its own Terminal window. GPS lock takes 30 to 60 s before a mission can be uploaded. ArduPlane's working files (`eeprom.bin`, `terrain/`, logs) go in `sim/.sitl/` (gitignored).

Settings, all in `sitl_common.sh`:

| Variable | Default | |
|---|---|---|
| `SITL_HOME` | Nose Hill Park, Calgary, 1100 m | lat,lon,alt,heading |
| `SITL_RTF` | `1` | Gazebo speed versus real time |
| `SITL_WORLD` | `zephyr_runway.sdf` | world in `ardupilot_gazebo/worlds/` |

Gazebo specifics:
- ArduPlane runs with `--model JSON` and the Zephyr parameters, plus `gazebo/zephyr-scout.parm` (simulated airspeed sensor, and no takeoff attitude check because the Zephyr starts nose-up).
- The bridge uses a 45 degree takeoff climb for the Zephyr (`SCOUT_TAKEOFF_PITCH_DEG`); 15 degrees otherwise.
- The stock world runs as fast as it can; `gz_server.sh` sets it to real time.
- `GZ_IP=127.0.0.1` keeps Gazebo's discovery on loopback (multicast fails on some networks).
- The Zephyr can only launch from its nose-up start pose. After a landing, run `launch.sh` again to fly another mission.

## Test

```
bash sim/tests/run_e2e.sh gazebo                # start everything headless, run all flight tests, shut down
bash sim/tests/run_e2e.sh plane                 # same on the built-in model
bash sim/tests/run_e2e.sh gazebo full_mission   # one scenario
```

Scenarios (`tests/e2e_sitl.py`): input validation, full mission (take off, waypoints, land at home), stop mid-mission, re-plan in the air, single and 50-waypoint missions. Process logs in `sim/.sitl/test-logs/`, ArduPilot flight logs (`*.BIN`) in `sim/.sitl/logs/`. With the stack already running, `python3 sim/tests/e2e_sitl.py` runs the same tests against it.
