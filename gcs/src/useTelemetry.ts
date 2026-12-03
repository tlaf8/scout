import { useCallback, useEffect, useRef, useState } from 'react'
import type { LatLon, MissionEvent, UavStatus } from './types'

const WS_URL = 'ws://localhost:8765'
const RECONNECT_DELAY_MS = 2000

export interface MissionAck {
  success: boolean
  errorCode: number
  reason?: string
}

/** Progress through the uploaded mission; `waypoint` is 1-based. */
export interface MissionProgress {
  active: boolean
  waypoint: number
  waypoints: number
  /** Search finished or stopped; the aircraft is on its way home to land. */
  landing?: boolean
}

export interface TelemetryState {
  uav: UavStatus
  track: LatLon[]
  events: MissionEvent[]
  mockActive: boolean
  /** True while the WebSocket to the bridge is open. */
  bridgeOpen: boolean
  missionAck: MissionAck | null
  missionProgress: MissionProgress | null
  /** Increments each time the bridge reports the last waypoint reached. */
  missionCompleteCount: number
  /** Increments when the battery reserve stops a mission (aircraft returns to land). */
  batteryRtlCount: number
  /** Increments when the aircraft lands and disarms after a mission. */
  landedCount: number
  clearMissionAck: () => void
  /** Takeoff/landing point reported by the autopilot, or null if unknown. */
  home: LatLon | null
  /** Ask the autopilot to move home; resolves via a 'home_ack' event. */
  setHome: (ll: LatLon) => boolean
  /** Returns false if the bridge is not connected and nothing was sent. */
  send: (msg: object) => boolean
}

const DISCONNECTED_UAV: UavStatus = {
  connected: false,
  batteryPct: 0,
  batteryMinutes: 0,
  gps: { fix: 'lost', hdop: 99.9, accuracyM: 99.9 },
  position: { lat: 51.113, lon: -114.11 },
  altitudeAglM: 0,
  groundSpeedMps: 0,
  headingDeg: 0,
  link: { quality: 'lost', latencyMs: 0 },
  mode: 'No link',
}

let eventSeq = 0

function makeEvent(message: string, tone: MissionEvent['tone'] = 'ok'): MissionEvent {
  eventSeq += 1
  return { id: `evt-live-${Date.now()}-${eventSeq}`, time: new Date().toISOString(), tone, message }
}

export function useTelemetry(): TelemetryState {
  const [uav, setUav] = useState<UavStatus>(DISCONNECTED_UAV)
  const [track, setTrack] = useState<LatLon[]>([])
  const [events, setEvents] = useState<MissionEvent[]>([])
  const [mockActive, setMockActive] = useState(false)
  const [missionAck, setMissionAck] = useState<MissionAck | null>(null)
  const [missionProgress, setMissionProgress] = useState<MissionProgress | null>(null)
  const [missionCompleteCount, setMissionCompleteCount] = useState(0)
  const [batteryRtlCount, setBatteryRtlCount] = useState(0)
  const [landedCount, setLandedCount] = useState(0)
  const [bridgeOpen, setBridgeOpen] = useState(false)
  const [home, setHomeState] = useState<LatLon | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevModeRef = useRef<string | null>(null)
  const prevConnectedRef = useRef<boolean>(false)
  const everConnectedRef = useRef<boolean>(false)

  const appendEvent = (message: string, tone: MissionEvent['tone'] = 'ok') => {
    setEvents((prev) => [...prev, makeEvent(message, tone)])
  }

  const send = useCallback((msg: object) => {
    if (wsRef.current?.readyState !== WebSocket.OPEN) return false
    wsRef.current.send(JSON.stringify(msg))
    return true
  }, [])

  const clearMissionAck = useCallback(() => setMissionAck(null), [])
  const setHome = useCallback((ll: LatLon) => send({ type: 'set_home', lat: ll.lat, lon: ll.lon }), [send])

  useEffect(() => {
    let alive = true

    function connect() {
      if (!alive) return
      const ws = new WebSocket(WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        if (!alive) { ws.close(); return }
        setBridgeOpen(true)
        if (everConnectedRef.current) {
          appendEvent('Bridge reconnected — telemetry live', 'ok')
        }
      }

      ws.onmessage = (e) => {
        if (!alive) return
        let data: Record<string, unknown>
        try { data = JSON.parse(e.data as string) } catch { return }

        // Control messages from bridge (have a 'type' discriminator)
        if (typeof data.type === 'string') {
          if (data.type === 'mission_ack') {
            const ack: MissionAck = {
              success: data.success === true,
              errorCode: typeof data.errorCode === 'number' ? data.errorCode : 0,
              reason: typeof data.reason === 'string' ? data.reason : undefined,
            }
            setMissionAck(ack)
            appendEvent(
              ack.success ? 'Mission uploaded — AUTO mode set' : `Mission upload failed (${ack.reason ?? `code ${ack.errorCode}`})`,
              ack.success ? 'ok' : 'crit',
            )
          } else if (data.type === 'home_ack') {
            appendEvent(
              data.success === true
                ? 'Takeoff / landing point moved'
                : data.reason === 'armed'
                  ? 'Takeoff / landing point is locked while the aircraft is armed'
                  : `Could not move takeoff / landing point (${typeof data.reason === 'string' ? data.reason : `code ${data.errorCode}`})`,
              data.success === true ? 'ok' : 'crit',
            )
          } else if (data.type === 'mission_complete') {
            setMissionCompleteCount((n) => n + 1)
            appendEvent('Search complete — landing at the takeoff/landing point', 'ok')
          } else if (data.type === 'battery_rtl') {
            setBatteryRtlCount((n) => n + 1)
            const pct = typeof data.batteryPct === 'number' ? `${data.batteryPct}%` : 'low'
            appendEvent(`Battery ${pct} — mission stopped, returning to land`, 'warn')
          } else if (data.type === 'landed') {
            setLandedCount((n) => n + 1)
            appendEvent('Landed at the takeoff/landing point', 'ok')
          }
          return
        }

        const telem = data as unknown as {
          uav?: UavStatus
          track?: LatLon[]
          mockActive?: boolean
          mission?: MissionProgress | null
          home?: LatLon | null
        }
        if (!telem.uav || !Array.isArray(telem.track)) return
        setMissionProgress(telem.mission ?? null)
        const h = telem.home
        setHomeState((prev) => {
          if (!h || typeof h.lat !== 'number' || typeof h.lon !== 'number') return null
          return prev && prev.lat === h.lat && prev.lon === h.lon ? prev : { lat: h.lat, lon: h.lon }
        })
        setUav(telem.uav)
        setTrack(telem.track)
        if (telem.mockActive !== undefined) setMockActive(telem.mockActive)

        if (telem.uav.connected && !prevConnectedRef.current) {
          everConnectedRef.current = true
          appendEvent('UAV connected', 'ok')
        } else if (!telem.uav.connected && prevConnectedRef.current) {
          appendEvent('UAV link lost', 'crit')
        }
        prevConnectedRef.current = telem.uav.connected

        if (prevModeRef.current !== null && prevModeRef.current !== telem.uav.mode) {
          appendEvent(`Mode → ${telem.uav.mode}`, 'ok')
        }
        prevModeRef.current = telem.uav.mode
      }

      ws.onerror = () => {
        // handled by onclose
      }

      ws.onclose = () => {
        if (!alive) return
        setUav(DISCONNECTED_UAV)
        setMockActive(false)
        setBridgeOpen(false)
        setHomeState(null)
        if (everConnectedRef.current) {
          appendEvent('Bridge disconnected — retrying…', 'warn')
        }
        reconnectRef.current = setTimeout(connect, RECONNECT_DELAY_MS)
      }
    }

    connect()

    return () => {
      alive = false
      if (reconnectRef.current) clearTimeout(reconnectRef.current)
      wsRef.current?.close()
    }
  }, [])

  return {
    uav, track, events, mockActive, bridgeOpen,
    missionAck, missionProgress, missionCompleteCount, batteryRtlCount, landedCount,
    clearMissionAck, send, home, setHome,
  }
}
