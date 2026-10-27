# SCOUT GCS

Operator monitoring screen for the SCOUT UAV. This version is a static prototype: all data is hard-coded in `src/mock/staticMission.ts` and nothing connects to a UAV yet. Requirements: `../docs/gcs-requirements.md`.

## Setup

```
npm install
./scripts/fetch-calgary-map.sh   # once, while online; needs `brew install pmtiles`
npm run dev                      # http://localhost:5173
```

Other commands: `npm test`, `npm run typecheck`, `npm run build`.

## Local files (gitignored)

- `public/map/`: offline Calgary basemap, fonts and sprites from the fetch script. Without it the map shows a "data not found" notice.
- `public/local/`: optional preview images. `camera.jpg` fills the camera panel and `snapshot-1.jpg` to `snapshot-3.jpg` fill the detection snapshots; drawn placeholders are shown when they are missing.

## Layout

- `src/components/`: header, sidebar, camera, detection, events and instrument panels
- `src/map/`: offline MapLibre map and its style
- `src/mock/staticMission.ts`: the static data (replace with live sources later)
- `src/types.ts`: the data the UI renders
