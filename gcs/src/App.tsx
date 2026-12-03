import { useCallback, useEffect, useRef, useState } from 'react'
import { CameraPanel } from './components/CameraPanel'
import { DetectionPanel, type Decision } from './components/DetectionPanel'
import { EventsPanel } from './components/EventsPanel'
import { Header } from './components/Header'
import { Instruments } from './components/Instruments'
import { MissionPanel, type MissionPhase } from './components/MissionPanel'
import { Sidebar } from './components/Sidebar'
import { MapPanel } from './map/MapPanel'
import { staticMission } from './mock/staticMission'
import { missionErrorText } from './missionErrors'
import { PRESETS, type SearchArea } from './presets'
import type { LatLon, Mission, Payload, UavStatus } from './types'
import { useTelemetry, type MissionProgress } from './useTelemetry'
import './App.css'

// Camera optics config for the video feed
const CAMERA_CONFIG = { src: '', halfFovDeg: 24, rangeM: 260 } as const

// Initial UAV state shown before the bridge connects (matches DISCONNECTED_UAV in useTelemetry)
const OFFLINE_UAV: UavStatus = {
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

const LIVE_BASE: Mission = {
  name: 'SCOUT',
  state: 'STANDBY',
  now: new Date().toISOString(),
  timeZone: 'America/Edmonton',
  uav: OFFLINE_UAV,
  payload: {
    rgb: { state: 'offline', resolution: '—', fps: 0 },
    thermal: { state: 'not-fitted' },
    detector: { state: 'unavailable' },
  },
  camera: CAMERA_CONFIG,
  detections: [],
  events: [],
  track: [],
  waypoints: [],
}

function payloadFromConnection(connected: boolean): Payload {
  if (!connected) return LIVE_BASE.payload
  return {
    rgb: { state: 'offline', resolution: '—', fps: 0 },
    thermal: { state: 'available' },
    detector: { state: 'ready' },
  }
}

type EndReason = 'search_done' | 'battery'

/** Operator-facing mission state for the header. */
function describeState(
  phase: MissionPhase, progress: MissionProgress | null, endReason: EndReason, landed: boolean,
): { label: string; tone?: Mission['stateTone'] } {
  switch (phase) {
    case 'standby': return { label: 'Standby — no mission loaded' }
    case 'planning': return { label: 'Planning — set the search area', tone: 'accent' }
    case 'ready': return { label: 'Ready — mission saved, not flying', tone: 'accent' }
    case 'uploading': return { label: 'Uploading mission to aircraft…', tone: 'accent' }
    case 'active':
      return {
        label: progress && progress.waypoint > 0
          ? `Searching — waypoint ${progress.waypoint} of ${progress.waypoints}`
          : 'Searching — taking off',
        tone: 'ok',
      }
    case 'complete':
      if (landed) return { label: 'Landed at takeoff/landing point', tone: 'ok' }
      return endReason === 'battery'
        ? { label: 'Low battery — returning to land', tone: 'warn' }
        : { label: 'Search complete — returning to land', tone: 'ok' }
  }
}

const isDemo = new URLSearchParams(window.location.search).get('demo') === 'true'

// Bridge-side timeouts total ~20 s (upload + arm/AUTO); allow margin before giving up.
const UPLOAD_TIMEOUT_MS = 30_000

export default function App({ mission: missionProp }: { mission?: Mission }) {
  const telemetry = useTelemetry()

  // --- Mission planning state ---
  const [phase, setPhase] = useState<MissionPhase>('standby')
  const [planningWaypoints, setPlanningWaypoints] = useState<LatLon[]>([])  // in-progress (orange)
  const [savedWaypoints, setSavedWaypoints] = useState<LatLon[]>([])        // confirmed after Save
  const [uploadError, setUploadError] = useState<string | null>(null)

  // Transition to complete only when a mock mission (mockActive was true) finishes.
  // Without this guard, the effect fires immediately in live mode where mockActive is never true.
  const prevMockRef = useRef(false)
  useEffect(() => {
    if (phase === 'active') {
      if (prevMockRef.current && !telemetry.mockActive) {
        const timer = setTimeout(() => setPhase('complete'), 500)
        return () => clearTimeout(timer)
      }
      prevMockRef.current = telemetry.mockActive
    }
  }, [phase, telemetry.mockActive])

  // Transition phase on mission upload acknowledgement from ArduPilot.
  useEffect(() => {
    if (!telemetry.missionAck || phase !== 'uploading') return
    if (telemetry.missionAck.success) {
      setPhase('active')
      setUploadError(null)
    } else {
      setPhase('ready')
      setUploadError(missionErrorText(telemetry.missionAck.reason, telemetry.missionAck.errorCode))
    }
  }, [telemetry.missionAck, phase])

  // Never leave the operator stuck on "Uploading": bail out on bridge loss or timeout.
  useEffect(() => {
    if (phase !== 'uploading') return
    if (!telemetry.bridgeOpen) {
      setPhase('ready')
      setUploadError(missionErrorText('bridge_offline', -1))
      return
    }
    const timer = setTimeout(() => {
      setPhase('ready')
      setUploadError(missionErrorText('gcs_timeout', -1))
    }, UPLOAD_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [phase, telemetry.bridgeOpen])

  // Live mission end: the bridge reports the last waypoint reached, or the battery
  // reserve stopped the search. Either way the aircraft is now flying home to land.
  const completeCountAtStart = useRef(0)
  const batteryRtlAtStart = useRef(0)
  const landedAtStart = useRef(0)
  const [endReason, setEndReason] = useState<EndReason>('search_done')
  const [landed, setLanded] = useState(false)
  useEffect(() => {
    if (phase === 'active' && telemetry.missionCompleteCount > completeCountAtStart.current) {
      setEndReason('search_done')
      setPhase('complete')
    }
  }, [phase, telemetry.missionCompleteCount])
  useEffect(() => {
    if ((phase === 'active' || phase === 'uploading') && telemetry.batteryRtlCount > batteryRtlAtStart.current) {
      setEndReason('battery')
      setPhase('complete')
    }
  }, [phase, telemetry.batteryRtlCount])
  useEffect(() => {
    if (phase === 'complete' && telemetry.landedCount > landedAtStart.current) setLanded(true)
  }, [phase, telemetry.landedCount])

  // After a page reload mid-flight, pick the running mission back up.
  useEffect(() => {
    if (phase === 'standby' && telemetry.missionProgress?.active) {
      completeCountAtStart.current = telemetry.missionCompleteCount
      setPhase('active')
    }
  }, [phase, telemetry.missionProgress, telemetry.missionCompleteCount])

  // A generated pattern keeps its search box so it can be moved/resized; null = hand-placed route.
  type Pattern = { presetId: string; area: SearchArea }
  const [pattern, setPattern] = useState<Pattern | null>(null)
  const [savedPattern, setSavedPattern] = useState<Pattern | null>(null)

  const handlePlan = useCallback(() => {
    setPlanningWaypoints([])
    setPattern(null)
    setPhase('planning')
  }, [])

  const handleSave = useCallback(() => {
    setSavedWaypoints(planningWaypoints)
    setSavedPattern(pattern)
    setPhase('ready')
  }, [planningWaypoints, pattern])

  const handleCancel = useCallback(() => {
    setPlanningWaypoints([])
    setPattern(null)
    setPhase('standby')
  }, [])

  const handleEdit = useCallback(() => {
    setPlanningWaypoints(savedWaypoints)
    setPattern(savedPattern)
    setPhase('planning')
  }, [savedWaypoints, savedPattern])

  const handleExecute = useCallback(() => {
    telemetry.clearMissionAck()
    completeCountAtStart.current = telemetry.missionCompleteCount
    batteryRtlAtStart.current = telemetry.batteryRtlCount
    landedAtStart.current = telemetry.landedCount
    setLanded(false)
    if (!telemetry.send({ type: 'upload_mission', waypoints: savedWaypoints })) {
      setUploadError(missionErrorText('bridge_offline', -1))
      return
    }
    setUploadError(null)
    setPhase('uploading')
  }, [telemetry, savedWaypoints])

  const handleStop = useCallback(() => {
    telemetry.send({ type: 'stop_mission' })
    setPhase(savedWaypoints.length > 0 ? 'ready' : 'standby')
  }, [telemetry, savedWaypoints])

  const handleReset = useCallback(() => {
    setSavedWaypoints([])
    setPlanningWaypoints([])
    setPattern(null)
    setSavedPattern(null)
    setUploadError(null)
    setPhase('standby')
  }, [])

  // Presets are built at the centre of the visible map (aircraft position until the map reports);
  // the operator then drags them into place.
  const [mapCenter, setMapCenter] = useState<LatLon | null>(null)
  const presetCenter = mapCenter ?? telemetry.uav.position
  const handleLoadPreset = useCallback((presetId: string) => {
    const preset = PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    const area: SearchArea = { center: presetCenter, ...preset.size }
    setPattern({ presetId, area })
    setPlanningWaypoints(preset.build(area))
    setUploadError(null)
    setPhase('planning')
  }, [presetCenter])

  // Moving or resizing the search box regenerates the pattern inside it.
  const presetId = pattern?.presetId
  const handleSearchAreaChange = useCallback((area: SearchArea) => {
    const preset = PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    setPattern({ presetId: preset.id, area })
    setPlanningWaypoints(preset.build(area))
  }, [presetId])

  const handleRemoveWaypoint = useCallback((index: number) => {
    setPattern(null) // hand-edited: no longer the generated pattern
    setPlanningWaypoints((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const handleMapClick = useCallback((ll: LatLon) => {
    setPlanningWaypoints((prev) => [...prev, ll])
  }, [])

  // --- Mission data ---
  const base = missionProp ?? (isDemo ? staticMission : LIVE_BASE)
  const { label: stateLabel, tone: stateTone } = describeState(phase, telemetry.missionProgress, endReason, landed)
  const mission: Mission = {
    ...base,
    name: 'SCOUT',
    state: stateLabel,
    stateTone,
    now: new Date().toISOString(),
    uav: telemetry.uav,
    payload: isDemo ? base.payload : payloadFromConnection(telemetry.uav.connected),
    track: telemetry.track.length > 0 ? telemetry.track : base.track,
    detections: isDemo ? base.detections : [],
    events: telemetry.events.length > 0 ? telemetry.events : base.events,
    // Show saved waypoints on map when ready/active/complete
    waypoints: phase === 'ready' || phase === 'active' || phase === 'complete' ? savedWaypoints : [],
  }

  const [index, setIndex] = useState(0)
  const [decisions, setDecisions] = useState<Record<string, Decision>>({})
  const detection = mission.detections[index]
  const { uav, payload } = mission

  return (
    <div className="app">
      <Header mission={mission} />
      <main className="workspace">
        <Sidebar uav={uav} payload={payload} />

        <div className="center-column">
          <CameraPanel
            camera={mission.camera}
            rgb={payload.rgb}
            thermalAvailable={payload.thermal.state !== 'not-fitted'}
            headingDeg={uav.headingDeg}
            detection={detection && decisions[detection.id] !== 'dismissed' ? detection : undefined}
          />
          <MapPanel
            uav={{ position: uav.position, headingDeg: uav.headingDeg }}
            track={mission.track}
            waypoints={mission.waypoints}
            detections={mission.detections.filter((d) => decisions[d.id] !== 'dismissed')}
            selectedId={detection?.id}
            planningWaypoints={phase === 'planning' ? planningWaypoints : []}
            planning={phase === 'planning'}
            onMapClick={handleMapClick}
            onPlanningWaypointsChange={setPlanningWaypoints}
            planningActive={phase === 'planning'}
            home={telemetry.home}
            onCenterChange={setMapCenter}
            searchArea={phase === 'planning' ? pattern?.area ?? null : null}
            onSearchAreaChange={handleSearchAreaChange}
            onSetHome={telemetry.bridgeOpen ? telemetry.setHome : undefined}
          />
        </div>

        <div className="right-column">
          <MissionPanel
            phase={phase}
            plannedWaypoints={phase === 'planning' ? planningWaypoints : savedWaypoints}
            mockActive={telemetry.mockActive}
            progress={telemetry.missionProgress}
            uploadError={uploadError}
            onPlan={handlePlan}
            onLoadPreset={handleLoadPreset}
            onSave={handleSave}
            onCancel={handleCancel}
            onEdit={handleEdit}
            onExecute={handleExecute}
            onStop={handleStop}
            onReset={handleReset}
            onRemoveWaypoint={handleRemoveWaypoint}
            endReason={endReason}
            landed={landed}
          />
          <DetectionPanel
            detections={mission.detections}
            index={index}
            onIndexChange={setIndex}
            decisions={decisions}
            onDecide={(id, decision) => setDecisions((prev) => ({ ...prev, [id]: decision }))}
            timeZone={mission.timeZone}
          />
          <EventsPanel events={mission.events} timeZone={mission.timeZone} highlightTime={detection?.capturedAt} />
          <Instruments altitudeAglM={uav.altitudeAglM} groundSpeedMps={uav.groundSpeedMps} headingDeg={uav.headingDeg} />
        </div>
      </main>
    </div>
  )
}
