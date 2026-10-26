# SCOUT architecture

SCOUT is a VTOL UAV for search and rescue. This document covers the software layout, the GCS design, the boundaries between systems, and the GCS test strategy.

## Boundaries

| System | Owns | Does not do |
|---|---|---|
| ArduPilot / Pixhawk | Flight control, missions, failsafes; source of truth for aircraft state | |
| Mission Planner | Flight planning, waypoints, arming, mode changes, parameters, calibration | Detection display |
| mavlink-router (separate repo) | Routing MAVLink between Pixhawk, Mission Planner, onboard computer, GCS | |
| Onboard (camera + detection) | Frame capture, inference, DetectionEvents, DetectorStatus, video stream, target GPS estimate (recommended) | Flight control, UI |
| SCOUT GCS | Display, alerts, operator triage of detections, mission log | MAVLink routing, flight commands, flight planning |

The GCS is a normal MAVLink client on one mavlink-router endpoint. It does not open the serial port or forward packets.

## GCS internal architecture

One process, four layers, data flowing one way:

```
Inputs (adapters)  ->  Core (no I/O, no UI)  ->  UI
TelemetryInput         MissionState              telemetry panel, map, video,
DetectionInput         LinkMonitor               detection list, alerts,
VideoInput             AlertPolicy               event log, link bar
                       EventBus
                              \-> MissionLog (append-only)
```

Rules:
- Input adapters are the only code that touches the network and translate external messages into GCS types. Simulated or replayed adapters must be drop-in replacements.
- Core takes an injected clock so timeouts are testable.
- The UI reads MissionState and sends operator actions; it never reads network data directly.
- Video frames go straight to the UI; only timestamps are used to align them with detections.
- MissionLog records state changes, detections, alerts, operator actions and link changes, and can be replayed.
- The GCS never commands the aircraft.

## Data models

Cross-boundary contracts live in `contracts/`. GCS-internal models:

- **VehicleState**: position, AMSL and relative altitude, heading, ground speed, battery voltage and %, GPS fix and satellites, flight mode, armed, last update. Built from `HEARTBEAT`, `GLOBAL_POSITION_INT`, `VFR_HUD`, `SYS_STATUS`/`BATTERY_STATUS`, `GPS_RAW_INT`.
- **LinkStatus**: per link (telemetry, detection, video): connected, degraded or lost, plus age of last message.
- **MissionEvent**: timestamp, source, type, payload (log entry).
- **OperatorAction**: confirm or dismiss a detection, acknowledge an alert, add a note.

## GCS testing strategy

| Level | What | How |
|---|---|---|
| Unit | State updates, LinkMonitor timeouts, AlertPolicy | Fake clock, no I/O |
| Contract | Examples validate against schemas; adapters parse every example | `contracts/examples/` |
| Adapter | MAVLink to VehicleState | Recorded `.tlog` files |
| Integration | Full GCS against simulated UAV | ArduPilot SITL (optionally via mavlink-router with Mission Planner), `sim/` fake-detection publisher, video file as camera |
| Fault injection | Link loss, delay, malformed or out-of-order events, GPS loss, missing thermal camera | Options in `sim/` |
| Replay | Debriefs, regression | Feed saved MissionLog and tlog through replay adapters |
| UI | Light | Manual checklist plus startup smoke test |

## Milestones

- **M1 Telemetry + Link + Log:** repo layout, draft contracts, TelemetryInput, VehicleState, LinkMonitor, MissionLog, minimal screen, unit tests. Done when GCS values match Mission Planner against SITL, the link shows "lost" after SITL stops and recovers on restart, the log has the expected events in order, and one command runs the tests.
- **M2:** DetectionEvent adapter, fake-detection publisher, detection list, alerts.
- **M3:** map and video.
