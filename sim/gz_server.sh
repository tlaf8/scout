#!/usr/bin/env bash
# sim/gz_server.sh: Gazebo server for SCOUT, set to SITL_RTF (real time by default).
# Used by launch.sh; the speed is set from here so it works whichever window runs it.
set -uo pipefail
# shellcheck source=sim/sitl_common.sh
source "$(dirname "$0")/sitl_common.sh"
bash -c "$GZ_SERVER_CMD" &
gz_set_realtime
wait
