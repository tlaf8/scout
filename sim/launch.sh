#!/usr/bin/env bash
# sim/launch.sh: start the full SITL simulation stack, each process in its own Terminal window.
#
#   bash sim/launch.sh                  # Gazebo Zephyr (3D view)
#   SITL_NO_GAZEBO=1 bash sim/launch.sh # ArduPlane's built-in plane model, no 3D view
#
# Paths and overrides are in sim/sitl_common.sh. Headless runs with tests: sim/tests/run_e2e.sh.

set -euo pipefail
# shellcheck source=sim/sitl_common.sh
source "$(dirname "$0")/sitl_common.sh"

SITL_NO_GAZEBO="${SITL_NO_GAZEBO:-0}"
MODE=gazebo; [[ "$SITL_NO_GAZEBO" == "1" ]] && MODE=plane

echo "Cleaning up any stale simulation processes..."
sitl_stop_all
sleep 1
sitl_validate "$MODE" || exit 1

open_terminal() {
  local title="$1"
  local cmd="$2"
  osascript <<APPLESCRIPT >/dev/null
tell application "Terminal"
  do script "printf '\\\\033]0;$title\\\\007'; $cmd"
end tell
APPLESCRIPT
}

if [[ "$MODE" == "plane" ]]; then
  echo "Starting SCOUT SITL stack (standalone, no Gazebo)"
  echo "  Home: $SITL_HOME"
  open_terminal "ardupilot-sitl" "$SITL_PLANE_CMD"
else
  echo "Starting SCOUT SITL stack (Gazebo)"
  echo "  World: $SITL_WORLD"
  echo "  Home:  $SITL_HOME"
  # macOS needs the Gazebo server and GUI in separate processes.
  open_terminal "gz-server" "bash '$SCOUT_DIR/sim/gz_server.sh'"
  sleep 3
  open_terminal "gz-gui" "$GZ_GUI_CMD"
  # ArduPlane binary run directly: sim_vehicle.py can't open nested AppleScript terminals on macOS.
  open_terminal "ardupilot-sitl" "$SITL_GAZEBO_CMD"
fi

sleep 2
# MAVLink -> WebSocket bridge (port 8765). It retries until SITL is up.
BRIDGE="$BRIDGE_CMD"; [[ "$MODE" == "gazebo" ]] && BRIDGE="$BRIDGE_GAZEBO_CMD"
open_terminal "mavlink-bridge" "$BRIDGE"

echo ""
echo "Processes launched. Start the GCS with:"
echo "  cd gcs && npm run dev"
echo ""
echo "GCS:    http://localhost:5173"
echo "Bridge: ws://localhost:8765"
echo "GPS lock takes about 30 to 60 s before a mission can be uploaded."
