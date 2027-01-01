// Data the UI renders. Detection fields follow contracts/detection_event.schema.json (camelCase);
// telemetry fields mirror what the GCS will derive from MAVLink.

export type Tone = 'ok' | 'warn' | 'crit'

export interface LatLon {
  lat: number
  lon: number
}

export interface UavStatus {
  connected: boolean
  batteryPct: number
  batteryMinutes: number
  gps: { fix: 'ok' | 'degraded' | 'lost'; hdop: number; accuracyM: number }
  position: LatLon
  altitudeAglM: number
  groundSpeedMps: number
  headingDeg: number
  link: { quality: 'good' | 'weak' | 'lost'; latencyMs: number }
  mode: string
}

export interface Payload {
  rgb: { state: 'streaming' | 'stale' | 'offline'; resolution: string; fps: number }
  thermal: { state: 'available' | 'active' | 'not-fitted' }
  detector: { state: 'ready' | 'running' | 'unavailable' }
}

export interface Detection {
  id: string
  label: string
  class: 'person' | 'heat_source'
  sensor: 'rgb' | 'thermal' | 'fused'
  confidence: number // 0..1
  bbox: { x: number; y: number; w: number; h: number } // normalized image coordinates
  capturedAt: string // ISO 8601, UTC
  estimatedPosition: LatLon & { uncertaintyM?: number }
  snapshotSrc: string // operator-provided local image; placeholder shown if missing
}

export interface MissionEvent {
  id: string
  time: string // ISO 8601, UTC
  tone: Tone
  message: string
}

export interface Mission {
  name: string
  state: string
  /** Colour of the mission-state pill; default is neutral. */
  stateTone?: Tone | 'accent'
  now: string // ISO 8601, UTC
  timeZone: string // IANA zone used for display
  uav: UavStatus
  payload: Payload
  camera: { src: string; halfFovDeg: number; rangeM: number }
  detections: Detection[] // newest first
  events: MissionEvent[] // oldest first
  track: LatLon[]
  waypoints: LatLon[]
}
