# sim/sitl_common.sh: settings and commands shared by launch.sh and tests/run_e2e.sh.
# Source it; do not run it.
#
# Expects ArduPilot and ardupilot_gazebo to be siblings of this repo:
#   <parent>/ardupilot/
#   <parent>/ardupilot_gazebo/
#   <parent>/scout/          <- this repo
#
# Override with env vars or a local .env file:
#   ARDUPILOT_DIR, ARDUPILOT_GAZEBO_DIR, SITL_WORLD, SITL_HOME, SITL_RTF

SCOUT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
REPO_PARENT="$(dirname "$SCOUT_DIR")"

if [[ -f "$SCOUT_DIR/.env" ]]; then
  # shellcheck disable=SC1091
  set -a; source "$SCOUT_DIR/.env"; set +a
fi

ARDUPILOT_DIR="${ARDUPILOT_DIR:-$REPO_PARENT/ardupilot}"
ARDUPILOT_GAZEBO_DIR="${ARDUPILOT_GAZEBO_DIR:-$REPO_PARENT/ardupilot_gazebo}"
SITL_WORLD="${SITL_WORLD:-zephyr_runway.sdf}"
# Home position (Nose Hill Park, Calgary). With Gazebo, ArduPilot places the world origin here.
SITL_HOME="${SITL_HOME:-51.113,-114.11,1100,0}"
# Gazebo speed versus real time. The stock world runs as fast as it can (about 11x),
# which makes the GCS look wrong; 1 = real time.
SITL_RTF="${SITL_RTF:-1}"

# arduplane writes eeprom.bin, terrain/ and crash dumps to its working directory; keep them here.
SITL_DIR="$SCOUT_DIR/sim/.sitl"
ARDUPLANE="$ARDUPILOT_DIR/build/sitl/bin/arduplane"
PYTHON="$ARDUPILOT_DIR/.venv/bin/python"
# Same as `sim_vehicle.py -v ArduPlane -f gazebo-zephyr --model JSON`, plus SCOUT overrides.
ZEPHYR_PARAMS="$ARDUPILOT_DIR/Tools/autotest/default_params/gazebo-zephyr.parm,$SCOUT_DIR/sim/gazebo/zephyr-scout.parm"

# Gazebo processes find each other by multicast, which fails on some networks
# ("No route to host"); keep it on loopback. Exported so gz service calls here use it too.
export GZ_IP="${GZ_IP:-127.0.0.1}"
GZ_ENV="export GZ_IP='$GZ_IP'; export GZ_SIM_SYSTEM_PLUGIN_PATH='$ARDUPILOT_GAZEBO_DIR/build'; export GZ_SIM_RESOURCE_PATH='$ARDUPILOT_GAZEBO_DIR/models:$ARDUPILOT_GAZEBO_DIR/worlds'"
GZ_SERVER_CMD="$GZ_ENV; gz sim -s -r '$ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD'"
GZ_GUI_CMD="$GZ_ENV; gz sim -g"
# Fresh eeprom each start so the parameter files are always applied
# (standalone and Gazebo share this folder but need different parameters).
SITL_PLANE_CMD="cd '$SITL_DIR' && rm -f eeprom.bin && '$ARDUPLANE' --model plane --home '$SITL_HOME' --serial0 tcp:5760"
SITL_GAZEBO_CMD="cd '$SITL_DIR' && rm -f eeprom.bin && '$ARDUPLANE' --model JSON --defaults '$ZEPHYR_PARAMS' --home '$SITL_HOME' --serial0 tcp:5760 -I0"
BRIDGE_CMD="cd '$SCOUT_DIR' && '$PYTHON' sim/mavlink_bridge.py"
# The Zephyr starts nose-up; a 15 degree takeoff pitches it over at 1 m and it drops onto the runway.
BRIDGE_GAZEBO_CMD="cd '$SCOUT_DIR' && SCOUT_TAKEOFF_PITCH_DEG=45 '$PYTHON' sim/mavlink_bridge.py"

# Kill anything left over from an earlier run.
sitl_stop_all() {
  pkill -f "gz sim" 2>/dev/null || true
  pkill -f "arduplane.*--model" 2>/dev/null || true
  pkill -f "sim_vehicle.py" 2>/dev/null || true
  pkill -f "sim/mavlink_bridge.py" 2>/dev/null || true
}

# Check the sibling checkouts are built. Arg: "gazebo" to also check Gazebo.
sitl_validate() {
  local error=0
  [[ -x "$ARDUPLANE" ]] || { echo "ERROR: arduplane not built. Run: cd $ARDUPILOT_DIR && ./waf plane"; error=1; }
  [[ -x "$PYTHON" ]] || { echo "ERROR: no Python venv at $ARDUPILOT_DIR/.venv (pip install -r sim/requirements.txt)"; error=1; }
  if [[ "${1:-}" == "gazebo" ]]; then
    command -v gz >/dev/null || { echo "ERROR: gz (Gazebo) not on PATH"; error=1; }
    [[ -f "$ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD" ]] || { echo "ERROR: world not found: $ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD"; error=1; }
    [[ -f "$ARDUPILOT_GAZEBO_DIR/build/libArduPilotPlugin.dylib" ]] || { echo "ERROR: ardupilot_gazebo plugin not built. Run: cmake --build $ARDUPILOT_GAZEBO_DIR/build"; error=1; }
    [[ -f "${ZEPHYR_PARAMS%%,*}" ]] || { echo "ERROR: not found: ${ZEPHYR_PARAMS%%,*}"; error=1; }
  fi
  mkdir -p "$SITL_DIR"
  return $error
}

# Wait for the Gazebo server, then set its speed to SITL_RTF.
gz_set_realtime() {
  local svc=""
  for _ in $(seq 1 30); do
    svc="$(gz service -l 2>/dev/null | grep '/set_physics$' | head -1 || true)"
    [[ -n "$svc" ]] && break
    sleep 1
  done
  [[ -n "$svc" ]] || { echo "ERROR: Gazebo server did not start"; return 1; }
  gz service -s "$svc" --reqtype gz.msgs.Physics --reptype gz.msgs.Boolean --timeout 3000 \
    --req "max_step_size: 0.001, real_time_factor: $SITL_RTF" >/dev/null
  echo "Gazebo running at ${SITL_RTF}x real time"
}
