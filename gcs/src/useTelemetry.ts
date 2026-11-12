import { useCallback, useEffect, useRef, useState } from 'react'
import type { LatLon, MissionEvent, UavStatus } from './types'

const WS_URL = 'ws://localhost:8765'
const RECONNECT_DELAY_MS = 2000

export interface TelemetryState {
  uav: UavStatus
  track: LatLon[]
  events: MissionEvent[]
  mockActive: boolean
  missionAck: { success: boolean; errorCode: number } | null
  send: (msg: object) => void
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

function makeEvent(message: string, tone: MissionEvent['tone'] = 'ok'): MissionEvent {
  return { id: `evt-live-${Date.now()}`, time: new Date().toISOString(), tone, message }
}

export function useTelemetry(): TelemetryState {
  const [uav, setUav] = useState<UavStatus>(DISCONNECTED_UAV)
  const [track, setTrack] = useState<LatLon[]>([])
  const [events, setEvents] = useState<MissionEvent[]>([])
  const [mockActive, setMockActive] = useState(false)
  const [missionAck, setMissionAck] = useState<{ success: boolean; errorCode: number } | null>(null)

  const wsRef = useRef<WebSocket | null>(null)
  const reconnectRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const prevModeRef = useRef<string | null>(null)
  const prevConnectedRef = useRef<boolean>(false)
  const everConnectedRef = useRef<boolean>(false)

  const appendEvent = (message: string, tone: MissionEvent['tone'] = 'ok') => {
    setEvents((prev) => [...prev, makeEvent(message, tone)])
  }

  const send = useCallback((msg: object) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify(msg))
    }
  }, [])

  useEffect(() => {
    let alive = true

    function connect() {
      if (!alive) return
      const ws = new WebSocket(WS_URL)
      wsRef.current = ws

      ws.onopen = () => {
        if (!alive) { ws.close(); return }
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
            const ack = { success: data.success as boolean, errorCode: (data.errorCode as number) ?? 0 }
            setMissionAck(ack)
            appendEvent(ack.success ? 'Mission uploaded — AUTO mode set' : `Mission upload failed (code ${ack.errorCode})`, ack.success ? 'ok' : 'crit')
          }
          return
        }

        const telem = data as unknown as { uav: UavStatus; track: LatLon[]; mockActive?: boolean }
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

  return { uav, track, events, mockActive, missionAck, send }
}
