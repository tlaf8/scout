# Contracts

Schemas and example messages for data that crosses the onboard/GCS boundary. This folder holds data definitions only, not shared code, so the two sides stay decoupled.

| Contract | Schema | Direction |
|---|---|---|
| DetectionEvent | `detection_event.schema.json` | onboard → GCS |
| DetectorStatus | `detector_status.schema.json` | onboard → GCS (periodic) |

Both are draft `schema_version` `0.1`.

Conventions:
- Every message carries `schema_version`.
- Timestamps are UTC ISO 8601.
- Units are in field names (`alt_rel_m`, `uncertainty_m`).
- Thermal-related fields are optional; the camera configuration is not final.

`examples/` holds sample messages. Tests on both sides should validate every example against its schema. GCS-internal models (VehicleState, LinkStatus, MissionEvent, OperatorAction) are documented in `docs/architecture.md` and are not contracts.

How detection events travel (inside MAVLink or a separate IP channel) is an open decision and doesn't affect these schemas.
