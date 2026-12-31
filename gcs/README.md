# SCOUT GCS

Operator screen for the SCOUT UAV. It shows live telemetry from ArduPilot through the MAVLink bridge (`../sim/mavlink_bridge.py`, WebSocket on `ws://localhost:8765`), plans a search mission on an offline map, uploads it and follows its progress. Requirements: `../docs/gcs-requirements.md`.

## Setup

```
npm install
./scripts/fetch-calgary-map.sh   # once, while online; needs `brew install pmtiles`
```

## Run with the simulator

```
SITL_NO_GAZEBO=1 bash ../sim/launch.sh   # ArduPlane SITL and the bridge; drop SITL_NO_GAZEBO for Gazebo
npm run dev                              # http://localhost:5173
```

`launch.sh` expects `ardupilot/` and `ardupilot_gazebo/` next to this repo and runs the bridge in ArduPilot's `.venv` (needs `pymavlink` and `websockets`). Home is Nose Hill Park; change it with `SITL_HOME`.

Without the bridge the screen stays in its disconnected state and shows no data. Open `http://localhost:5173/?demo=true` for sample detections and events from `src/mock/staticMission.ts`.

Other commands: `npm test`, `npm run typecheck`, `npm run build`.

## Local files (gitignored)

- `public/map/`: offline Calgary basemap, fonts and sprites from the fetch script. Without it the map shows a "data not found" notice.
- `public/local/`: optional preview images for demo mode. `camera.jpg` fills the camera panel and `snapshot-1.jpg` to `snapshot-3.jpg` fill the detection snapshots; drawn placeholders are shown when they are missing.

## Layout

- `src/App.tsx`: screen layout and mission flow (plan, save, upload, start)
- `src/useTelemetry.ts`: WebSocket client for the bridge
- `src/presets.ts`, `src/geometry.ts`: search pattern and map geometry
- `src/components/`: header, sidebar, camera, detection, mission, events and instrument panels
- `src/map/`: offline MapLibre map and its style
- `src/mock/staticMission.ts`: sample data for `?demo=true`
- `src/types.ts`: the data the UI renders
