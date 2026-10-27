# GCS v1 requirements

Status: draft v1. Architecture and boundaries are in `architecture.md`.

## 1. Purpose

A monitoring tool for one operator on one laptop during a SCOUT search-and-rescue mission. It shows what the aircraft sees and detects, where it is, and whether the links and systems are healthy. It complements Mission Planner / ArduPilot, which remain responsible for flight planning and vehicle control.

## 2. Must-have requirements

**Telemetry and status**
- Show UAV battery, GPS position, altitude, ground speed, flight mode and armed state.
- Show connection status for the telemetry, detection and video links, including the age of the last data received.

**Video**
- Show the live RGB camera feed.
- Show clearly when video is stale or disconnected (not just a frozen last frame).
- Telemetry and detections keep working when video is unavailable.

**Detections**
- Show each detection with its confidence score and time of capture.
- Alert the operator on a new detection.
- The operator can mark each detection **Confirmed** or **Dismissed**. No notes in v1.
- Target coordinates are labelled as **estimated**, with uncertainty shown when available.

**Map**
- Show UAV location, flight track and target detections.
- Work with no internet connection: the basemap is downloaded in advance (see `decisions/0002-offline-basemap.md`).

**Alerts** (two severity levels)
- Low battery
- GPS degraded or lost
- Telemetry lost
- Video lost
- Detector unavailable

**Mission event log**
- Record events to a file: link changes, alerts, detections, operator actions (confirm/dismiss), flight mode and arm/disarm changes.
- The log is stored locally and kept out of version control.

**Interface**
- Simple and operator-focused: video, alerts/detections and map visible together on one screen.

## 3. Nice-to-have / later

- Log replay.
- Planned mission and search routes on the map.
- Thermal cue marker on detections (thermal support must be architecturally possible; see assumptions).
- Offline map areas beyond Calgary city (e.g. the foothills).
- Satellite imagery, once a source that allows offline use is chosen.
- Radio signal strength display.

## 4. Out of scope

- Flight planning, mission upload, and any vehicle commands or control.
- MAVLink routing (handled by mavlink-router, separate repository).
- Thermal/RGB fusion in v1.
- Operator notes on detections.
- Multiple operators, multiple screens, multiple aircraft.
- User accounts and cloud features.
- Configurable alert rules.

## 5. Assumptions / TBD

**Assumptions**
- Camera is fixed (no gimbal); confirmed. Target position estimates are therefore less accurate and should be treated as approximate. The GCS shows no gimbal angle or zoom.
- SiK radio carries flight telemetry only. It is not assumed to carry live video.
- Detection events and the video stream use the higher-bandwidth payload link.
- The thermal camera is optional; the detection contract (`contracts/`) already allows `thermal` and `heat_source` values, and the GCS must work with RGB only.

**TBD**
- Payload/video communication link and its bandwidth (decision C).
- Video transport and resolution/frame rate (depends on the link).
- How detection events reach the GCS: inside MAVLink or a separate IP channel (decision B).
- Who computes target GPS: recommended onboard (decision A).
- Thresholds: low battery level, GPS degraded criteria, link and video staleness timeouts.
- Whether the GCS needs a still image per detection if video is lost.

**Decided**
- GCS stack: React + TypeScript + Vite (`decisions/0001-gcs-frontend-stack.md`).
- Basemap: offline OpenStreetMap tiles for Calgary city, rendered with MapLibre (`decisions/0002-offline-basemap.md`).
