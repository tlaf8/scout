#!/usr/bin/env bash
# sim/launch.sh: start the full SITL simulation stack
#
# Expects ArduPilot and ardupilot_gazebo to be siblings of this repo:
#   <parent>/ardupilot/
#   <parent>/ardupilot_gazebo/
#   <parent>/scout/          ← this repo
#
# Override with env vars or a local .env file:
#   ARDUPILOT_DIR=/path/to/ardupilot
#   ARDUPILOT_GAZEBO_DIR=/path/to/ardupilot_gazebo
#   SITL_WORLD=zephyr_runway.sdf

set -euo pipefail

SCOUT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
REPO_PARENT="$(dirname "$SCOUT_DIR")"

# Load .env if present
if [[ -f "$SCOUT_DIR/.env" ]]; then
  # shellcheck disable=SC1091
  set -a; source "$SCOUT_DIR/.env"; set +a
fi

ARDUPILOT_DIR="${ARDUPILOT_DIR:-$REPO_PARENT/ardupilot}"
ARDUPILOT_GAZEBO_DIR="${ARDUPILOT_GAZEBO_DIR:-$REPO_PARENT/ardupilot_gazebo}"
SITL_WORLD="${SITL_WORLD:-zephyr_runway.sdf}"
# Set SITL_NO_GAZEBO=1 to run ArduPlane SITL without Gazebo.
# Telemetry flows immediately; Gazebo 3D visualisation is skipped.
SITL_NO_GAZEBO="${SITL_NO_GAZEBO:-0}"
# Home position used in standalone mode (Nose Hill Park, Calgary)
SITL_HOME="${SITL_HOME:-51.113,-114.11,1100,0}"
# arduplane writes eeprom.bin, terrain/ and crash dumps to its working directory; keep them here.
SITL_DIR="$SCOUT_DIR/sim/.sitl"

# --- Cleanup stale simulation processes from previous runs ---
echo "Cleaning up any stale simulation processes..."
pkill -f "gz sim" 2>/dev/null || true
pkill -f "arduplane.*--model gazebo" 2>/dev/null || true
pkill -f "arduplane.*--model plane" 2>/dev/null || true
pkill -f "sim_vehicle.py" 2>/dev/null || true
pkill -f "mavlink_bridge.py" 2>/dev/null || true
sleep 1

# --- Validation ---
error=0
if [[ ! -d "$ARDUPILOT_DIR" ]]; then
  echo "ERROR: not found: $ARDUPILOT_DIR"
  error=1
fi
if [[ ! -f "$ARDUPILOT_DIR/build/sitl/bin/arduplane" ]]; then
  echo "ERROR: arduplane not built. Run: cd $ARDUPILOT_DIR && python3 waf plane"
  error=1
fi

if [[ "$SITL_NO_GAZEBO" != "1" ]]; then
  if [[ ! -d "$ARDUPILOT_GAZEBO_DIR" ]]; then
    echo "ERROR: not found: $ARDUPILOT_GAZEBO_DIR"
    error=1
  fi
  if [[ ! -f "$ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD" ]]; then
    echo "ERROR: world file not found: $ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD"
    error=1
  fi
  if [[ ! -f "$ARDUPILOT_GAZEBO_DIR/build/libArduPilotPlugin.dylib" ]]; then
    echo "ERROR: ardupilot_gazebo plugin not built. Run: cmake --build $ARDUPILOT_GAZEBO_DIR/build"
    error=1
  fi
fi

[[ $error -ne 0 ]] && exit 1
mkdir -p "$SITL_DIR"

open_terminal() {
  local title="$1"
  local cmd="$2"
  osascript <<APPLESCRIPT
tell application "Terminal"
  do script "printf '\\\\033]0;$title\\\\007'; $cmd"
end tell
APPLESCRIPT
}

if [[ "$SITL_NO_GAZEBO" == "1" ]]; then
  echo "Starting SCOUT SITL stack (standalone, no Gazebo)"
  echo "  Home: $SITL_HOME"
  echo ""

  # ArduPlane SITL in its own terminal; it lives as long as the window is open.
  # The bridge sends SYSTEM_TIME on first connect to kick arduplane's clock init.
  open_terminal "ardupilot-sitl" \
    "cd '$SITL_DIR' && '$ARDUPILOT_DIR/build/sitl/bin/arduplane' --home '$SITL_HOME' --model plane --serial0 tcp:5760"
  sleep 1
  open_terminal "mavlink-bridge" \
    "cd '$SCOUT_DIR' && source '$ARDUPILOT_DIR/.venv/bin/activate' && python3 sim/mavlink_bridge.py"
  # Bridge is already started in the terminal above; skip the separate bridge open_terminal.
  echo "Processes launched. Start the GCS with:"
  echo "  cd gcs && npm run dev"
  echo ""
  echo "GCS:    http://localhost:5173"
  echo "Bridge: ws://localhost:8765"
  exit 0
else
  GZ_PLUGIN_PATH="$ARDUPILOT_GAZEBO_DIR/build"
  GZ_RESOURCE_PATH="$ARDUPILOT_GAZEBO_DIR/models:$ARDUPILOT_GAZEBO_DIR/worlds"
  WORLD_PATH="$ARDUPILOT_GAZEBO_DIR/worlds/$SITL_WORLD"

  echo "Starting SCOUT SITL stack (Gazebo)"
  echo "  World:   $SITL_WORLD"
  echo "  Plugin:  $GZ_PLUGIN_PATH"
  echo ""

  # 1. Gazebo physics server
  open_terminal "gz-server" \
    "export GZ_SIM_SYSTEM_PLUGIN_PATH='$GZ_PLUGIN_PATH'; export GZ_SIM_RESOURCE_PATH='$GZ_RESOURCE_PATH'; gz sim -s -r '$WORLD_PATH'"

  sleep 2

  # 2. Gazebo GUI (macOS requires server and GUI in separate processes)
  open_terminal "gz-gui" \
    "export GZ_SIM_SYSTEM_PLUGIN_PATH='$GZ_PLUGIN_PATH'; export GZ_SIM_RESOURCE_PATH='$GZ_RESOURCE_PATH'; gz sim -g"

  sleep 2

  # 3. ArduPlane SITL, run binary directly (sim_vehicle.py can't open nested
  #    AppleScript terminals reliably on macOS; direct binary works fine).
  open_terminal "ardupilot-sitl" \
    "export GZ_SIM_SYSTEM_PLUGIN_PATH='$GZ_PLUGIN_PATH'; export GZ_SIM_RESOURCE_PATH='$GZ_RESOURCE_PATH'; cd '$SITL_DIR' && '$ARDUPILOT_DIR/build/sitl/bin/arduplane' --home '$SITL_HOME' --model gazebo --serial0 tcp:5760"

  sleep 2

  # 4. MAVLink → WebSocket bridge (port 8765)
  open_terminal "mavlink-bridge" \
    "cd '$SCOUT_DIR' && source '$ARDUPILOT_DIR/.venv/bin/activate' && python3 sim/mavlink_bridge.py"
fi

echo "Processes launched. Start the GCS with:"
echo "  cd gcs && npm run dev"
echo ""
echo "GCS:    http://localhost:5173"
echo "Bridge: ws://localhost:8765"
