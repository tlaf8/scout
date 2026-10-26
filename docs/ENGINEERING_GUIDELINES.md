# Engineering guidelines

Shared rules for everyone working on SCOUT. Architecture detail is in `architecture.md`; this file covers how we work.

## Repository structure
- `onboard/camera`, `onboard/detection`: onboard code
- `gcs/`: Ground Control Station
- `contracts/`: schemas and examples for onboard-to-GCS data; definitions only, no shared code
- `sim/`: fake UAV data sources and replay tools
- `scratch/`: prototypes; real code must not import from it
- `docs/decisions/`: short decision records

## Architecture boundaries
- **ArduPilot / Pixhawk** controls the aircraft. **Mission Planner** handles flight planning and vehicle control.
- **mavlink-router** lives in a separate repository. Do not implement routing or forwarding here.
- **Onboard** code captures frames, runs detection and produces detection events. It does not control the aircraft.
- **GCS** displays and logs mission data. It is a MAVLink client on a mavlink-router endpoint.

## GCS responsibilities
- Monitor the mission: video, detections, telemetry, link status, map, event log.
- Complement Mission Planner; never replace it.
- Never send flight commands.
- Input adapters are the only code that touches the network. Core logic has no I/O and no UI.

## Shared constraints
- Keep it simple: no microservices, no abstraction layers without a present need.
- Technology choices need a record in `docs/decisions/` before implementation.
- Data crossing the onboard/GCS boundary is defined in `contracts/`; changing it means updating schemas and examples together.
- Camera configuration is not final: thermal-related fields and features stay optional.

## Testing expectations
- Core logic has unit tests using an injected clock.
- Every example in `contracts/examples/` validates against its schema.
- Anything that touches the UAV must be testable with simulated data (ArduPilot SITL, `sim/` publishers, recorded logs) so no hardware is needed for normal development.
- Tests run with one documented command and must pass before merging.

## Git and branching
(Proposed; adjust as a team.)
- `main` is always working. No direct pushes; no force-pushes.
- Work on short-lived branches named `type/short-description` (e.g. `feat/telemetry-input`).
- Merge through pull requests with at least one review.
- Commit messages follow Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`), matching existing history.
- Keep commits small and focused.

## Code quality
- Readable over clever; match the style of surrounding code.
- Format and lint with the tools chosen in the technology decision records.
- Handle bad input from the network and from files (malformed, late, out-of-order, missing fields) without crashing.
- Comment the why, not the what.

## Security and IP
This project is subject to intellectual property agreements.
- Never commit secrets, keys, model weights, datasets, imagery, flight logs or recordings. `.gitignore` blocks the common ones; do not bypass it.
- Use `.env` for local configuration and keep `.env.example` current with placeholders only.
- Enable the secret-scanning hook once per clone (requires [gitleaks](https://github.com/gitleaks/gitleaks) 8.19 or newer):
  ```
  git config core.hooksPath .githooks
  ```
  The hook refuses to commit if gitleaks is missing. Do not use `--no-verify`.
- Do not push or share this repository outside the agreed team and hosting.
