# Decision records

One short file per decision, named `NNNN-short-title.md` (e.g. `0001-gcs-language-and-ui.md`).

Template:

```
# NNNN: Title
Status: proposed | accepted | superseded
Date: YYYY-MM-DD

## Context
## Decision
## Consequences
```

Recorded:
- `0001-gcs-frontend-stack.md`: React + TypeScript + Vite
- `0002-offline-basemap.md`: offline OSM basemap with MapLibre

Open decisions:
- A. Who estimates target GPS position (recommended: onboard)
- B. How detection events reach the GCS (inside MAVLink vs. separate IP channel)
- C. Video transport and radio link
