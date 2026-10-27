# 0001: GCS frontend stack
Status: accepted
Date: 2026-10-26

## Context
The GCS is a single-operator monitoring screen on a laptop. It needs a responsive UI that can later be fed by live telemetry and detection data, and it must run without internet access in the field.

## Decision
React + TypeScript + Vite in `gcs/`, tested with Vitest and Testing Library. No UI framework, state-management library or icon package; icons are inline SVG. Data reaches components through typed props so the static mock data (`gcs/src/mock/`) can be replaced by live sources.

## Consequences
- One toolchain for development, tests and the production build.
- All assets are bundled locally; nothing is loaded from a CDN.
- A backend or data adapter is still needed to bring MAVLink and detection data into the browser.
