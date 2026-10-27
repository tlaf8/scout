# 0002: Offline basemap
Status: accepted
Date: 2026-10-26

## Context
Search areas may have no internet connection, so the map cannot depend on an online tile service. Free high-resolution satellite imagery does not permit bulk download for offline use.

## Decision
- Render the map with MapLibre GL JS.
- Use OpenStreetMap vector tiles from a Protomaps daily build (ODbL), extracted for Calgary city (bbox `-114.32,50.84,-113.86,51.21`, zoom 0–15, about 41 MB) into a single PMTiles file, plus the matching fonts and sprites.
- `gcs/scripts/fetch-calgary-map.sh` downloads everything into `gcs/public/map/`, which is gitignored. Run it once per machine while online.
- No satellite view for now; the toggle is shown disabled.

## Consequences
- The map works fully offline once downloaded; a test checks the style references no external URLs.
- Map data is not in git; each machine runs the fetch script.
- Flying outside Calgary city needs a larger extract (change the bbox in the script and in `gcs/src/map/offlineStyle.ts`).
- Attribution "© OpenStreetMap contributors" must stay visible on the map.
