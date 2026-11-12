# 0003 — SITL MAVLink-to-WebSocket bridge

**Status:** accepted  
**Date:** 2026-11-11

## Context

The GCS is a browser app. Browsers cannot open raw TCP/UDP sockets, so they cannot connect directly to an ArduPilot SITL endpoint or to mavlink-router's UDP output.

## Decision

A lightweight Python process (`sim/mavlink_bridge.py`) runs alongside the GCS during simulation:

1. Connects to ArduPilot SITL on `tcp://127.0.0.1:5760` via pymavlink.
2. Parses HEARTBEAT, GLOBAL_POSITION_INT, VFR_HUD, GPS_RAW_INT, and SYS_STATUS.
3. Streams a JSON state snapshot to any connected WebSocket client on `ws://localhost:8765`.

The GCS (`gcs/src/useTelemetry.ts`) connects to the WebSocket and auto-reconnects.

## Scope

This bridge is a **simulation tool** (`sim/`). It is not the production telemetry path. Production will use the `SCOUT_MAVLINK_ENDPOINT` from `.env` routed through mavlink-router; that design is deferred.

## Consequences

- Zero new runtime dependencies in the GCS itself.
- One extra process to start during development (handled by `sim/launch.sh`).
- The bridge must be replaced or extended before connecting to real hardware.
