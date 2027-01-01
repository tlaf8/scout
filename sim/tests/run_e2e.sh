#!/usr/bin/env bash
# sim/tests/run_e2e.sh: start SITL + bridge headless, run the end-to-end tests, shut everything down.
#
#   bash sim/tests/run_e2e.sh gazebo                  # all flight scenarios on the Gazebo Zephyr
#   bash sim/tests/run_e2e.sh plane                   # same on ArduPlane's built-in model
#   bash sim/tests/run_e2e.sh gazebo full_mission     # one scenario
#   SITL_RTF=4 bash sim/tests/run_e2e.sh gazebo       # Gazebo 4x faster than real time
#
# Gazebo gets a fresh stack per scenario: the Zephyr can only launch from its nose-up
# start pose, and after landing it lies flat. Logs: sim/.sitl/test-logs/. Exit 0 only if all pass.

set -uo pipefail
# shellcheck source=sim/sitl_common.sh
source "$(dirname "$0")/../sitl_common.sh"

MODE="${1:-gazebo}"; shift || true
[[ "$MODE" == "gazebo" || "$MODE" == "plane" ]] || { echo "usage: $0 gazebo|plane [scenario ...]"; exit 2; }

sitl_stop_all
sleep 1
sitl_validate "$MODE" || exit 1
# Process output here; ArduPilot writes its own flight logs (*.BIN) to sim/.sitl/logs.
LOGS="$SITL_DIR/test-logs"; rm -rf "$LOGS"; mkdir -p "$LOGS"
PIDS=()

stop_stack() {
  for p in ${PIDS[@]+"${PIDS[@]}"}; do kill "$p" 2>/dev/null; done
  PIDS=()
  sitl_stop_all
  sleep 2
}
trap stop_stack EXIT INT TERM

start_stack() {  # arg: log name prefix
  if [[ "$MODE" == "gazebo" ]]; then
    bash -c "$GZ_SERVER_CMD" >"$LOGS/$1gazebo.log" 2>&1 & PIDS+=($!)
    gz_set_realtime || return 1
    bash -c "$SITL_GAZEBO_CMD" >"$LOGS/$1sitl.log" 2>&1 & PIDS+=($!)
    BRIDGE="$BRIDGE_GAZEBO_CMD"
  else
    bash -c "$SITL_PLANE_CMD" >"$LOGS/$1sitl.log" 2>&1 & PIDS+=($!)
    BRIDGE="$BRIDGE_CMD"
  fi
  sleep 2
  bash -c "$BRIDGE" >"$LOGS/$1bridge.log" 2>&1 & PIDS+=($!)
}

cd "$SCOUT_DIR"
E2E=("$PYTHON" -u sim/tests/e2e_sitl.py)   # it waits for GPS lock and home itself

if [[ "$MODE" == "plane" ]]; then
  start_stack "" || exit 1
  "${E2E[@]}" "$@"; exit $?
fi

# shellcheck disable=SC2207
SCENARIOS=($([[ $# -gt 0 ]] && echo "$@" || "${E2E[@]}" --list))
failed=()
for s in "${SCENARIOS[@]}"; do
  start_stack "$s-" || exit 1
  "${E2E[@]}" "$s" | grep -v "scenarios passed" || failed+=("$s")
  stop_stack
done
echo ""
echo "$(( ${#SCENARIOS[@]} - ${#failed[@]} ))/${#SCENARIOS[@]} scenarios passed${failed[*]:+ (failed: ${failed[*]})}"
[[ ${#failed[@]} -eq 0 ]]
