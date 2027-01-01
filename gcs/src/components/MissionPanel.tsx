import type { LatLon } from '../types'
import type { MissionProgress } from '../useTelemetry'
import { PRESETS } from '../presets'
import { CloseIcon, PlayIcon, RouteIcon, StopIcon } from './Icons'
import './MissionPanel.css'

export type MissionPhase = 'standby' | 'planning' | 'ready' | 'uploading' | 'active' | 'complete'

interface MissionPanelProps {
  phase: MissionPhase
  plannedWaypoints: LatLon[]
  mockActive: boolean
  progress?: MissionProgress | null
  uploadError?: string | null
  onPlan: () => void
  onLoadPreset: (presetId: string) => void
  onSave: () => void
  onCancel: () => void
  onEdit: () => void
  onExecute: () => void
  onStop: () => void
  onReset: () => void
  onRemoveWaypoint: (index: number) => void
  /** Why the mission ended (live missions). */
  endReason?: 'search_done' | 'battery'
  /** The aircraft has landed and disarmed. */
  landed?: boolean
}

const PHASE_LABEL: Record<MissionPhase, string> = {
  standby: 'Standby',
  planning: 'Planning',
  ready: 'Ready',
  uploading: 'Uploading',
  active: 'Active',
  complete: 'Complete',
}

const PHASE_TONE: Record<MissionPhase, string> = {
  standby: '',
  planning: 'accent',
  ready: 'ok',
  uploading: 'accent',
  active: 'ok',
  complete: 'ok',
}

export function MissionPanel({
  phase,
  plannedWaypoints,
  mockActive,
  progress,
  endReason = 'search_done',
  landed = false,
  uploadError,
  onPlan,
  onLoadPreset,
  onSave,
  onCancel,
  onEdit,
  onExecute,
  onStop,
  onReset,
  onRemoveWaypoint,
}: MissionPanelProps) {
  const tone = PHASE_TONE[phase]

  return (
    <section className="panel mission-panel" aria-label="Mission planning">
      <div className="panel-header">
        <RouteIcon />
        <span>Mission</span>
        <span className={`mission-phase-pill${tone ? ` tone-${tone}` : ''}`}>
          <span className="dot" />
          {PHASE_LABEL[phase]}
        </span>
      </div>

      <div className="mission-body">
        {phase === 'standby' && (
          <div className="mission-row mission-row-centered">
            <p className="mission-hint">No mission planned.</p>
            <button className="mission-btn mission-btn-primary" onClick={onPlan}>
              Plan Mission
            </button>
          </div>
        )}

        {phase === 'standby' && (
          <div className="mission-presets" role="group" aria-label="Preset missions">
            <p className="mission-hint">Or start from a search pattern:</p>
            {PRESETS.map((p) => (
              <button key={p.id} className="mission-btn mission-preset" onClick={() => onLoadPreset(p.id)}>
                <span>{p.name}</span>
                <span className="mission-preset-desc">{p.description}</span>
              </button>
            ))}
          </div>
        )}

        {phase === 'planning' && (
          <>
            <p className="mission-hint">
              Click the map to add waypoints. Drag a waypoint to move it, or drag the route to move the whole mission.
            </p>
            <select
              className="mission-preset-select"
              aria-label="Load preset"
              value=""
              onChange={(e) => e.target.value && onLoadPreset(e.target.value)}
            >
              <option value="">Replace with a preset…</option>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.description})
                </option>
              ))}
            </select>
            {plannedWaypoints.length > 0 && (
              <ul className="mission-wp-list">
                {plannedWaypoints.map((wp, i) => (
                  <li key={i} className="mission-wp-item">
                    <span className="mission-wp-index">{i + 1}</span>
                    <span className="mission-wp-coords num">
                      {wp.lat.toFixed(4)}° N,&nbsp;{Math.abs(wp.lon).toFixed(4)}° W
                    </span>
                    <button
                      className="mission-wp-remove"
                      aria-label={`Remove waypoint ${i + 1}`}
                      onClick={() => onRemoveWaypoint(i)}
                    >
                      <CloseIcon />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="mission-actions">
              <button className="mission-btn" onClick={onCancel}>Cancel</button>
              <button
                className="mission-btn mission-btn-primary"
                onClick={onSave}
                disabled={plannedWaypoints.length < 2}
              >
                Save Mission
              </button>
            </div>
          </>
        )}

        {phase === 'ready' && (
          <>
            <p className="mission-hint">
              {plannedWaypoints.length} waypoint{plannedWaypoints.length !== 1 ? 's' : ''} ready to upload.
            </p>
            {uploadError && <p className="mission-error">{uploadError}</p>}
            <div className="mission-actions">
              <button className="mission-btn" onClick={onEdit}>Edit</button>
              <button className="mission-btn mission-btn-primary" onClick={onExecute}>
                <PlayIcon />
                Upload & Fly
              </button>
            </div>
          </>
        )}

        {phase === 'uploading' && (
          <div className="mission-row">
            <p className="mission-hint">Uploading mission to ArduPilot…</p>
          </div>
        )}

        {phase === 'active' && (
          <>
            <p className="mission-hint">
              {mockActive ? 'Demo mission running…' : 'Mission active: ArduPilot in AUTO'}
            </p>
            {!mockActive && progress && progress.waypoint > 0 && (
              <p className="mission-hint num" aria-label="Mission progress">
                Waypoint {progress.waypoint} of {progress.waypoints}
              </p>
            )}
            <div className="mission-actions">
              <button className="mission-btn mission-btn-stop" onClick={onStop}>
                <StopIcon />
                Stop and land
              </button>
            </div>
          </>
        )}

        {phase === 'complete' && (
          <>
            <p className="mission-hint">
              {landed
                ? 'The aircraft has landed at the takeoff/landing point.'
                : endReason === 'battery'
                  ? 'Battery reached the 25 % reserve. The search stopped and the aircraft is returning to land at the takeoff/landing point.'
                  : 'Search complete. The aircraft is returning to land at the takeoff/landing point.'}
            </p>
            <div className="mission-actions">
              <button className="mission-btn" onClick={onReset}>Reset</button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}
