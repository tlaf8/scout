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
import { PRESETS } from './presets'
import type { LatLon, Mission, Payload, UavStatus } from './types'
import { useTelemetry } from './useTelemetry'
import './App.css'

// Camera optics config — matches the Scout UAV's RGB camera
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

  // Live mission completion: the bridge reports the last waypoint reached.
  const completeCountAtStart = useRef(0)
  useEffect(() => {
    if (phase === 'active' && telemetry.missionCompleteCount > completeCountAtStart.current) {
      setPhase('complete')
    }
  }, [phase, telemetry.missionCompleteCount])

  // After a page reload mid-flight, pick the running mission back up.
  useEffect(() => {
    if (phase === 'standby' && telemetry.missionProgress?.active) {
      completeCountAtStart.current = telemetry.missionCompleteCount
      setPhase('active')
    }
  }, [phase, telemetry.missionProgress, telemetry.missionCompleteCount])

  const handlePlan = useCallback(() => {
    setPlanningWaypoints([])
    setPhase('planning')
  }, [])

  const handleSave = useCallback(() => {
    setSavedWaypoints(planningWaypoints)
    setPhase('ready')
  }, [planningWaypoints])

  const handleCancel = useCallback(() => {
    setPlanningWaypoints([])
    setPhase('standby')
  }, [])

  const handleEdit = useCallback(() => {
    setPlanningWaypoints(savedWaypoints)
    setPhase('planning')
  }, [savedWaypoints])

  const handleExecute = useCallback(() => {
    telemetry.clearMissionAck()
    completeCountAtStart.current = telemetry.missionCompleteCount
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
    setPlanningWaypoints(preset.build(presetCenter))
    setUploadError(null)
    setPhase('planning')
  }, [presetCenter])

  const handleRemoveWaypoint = useCallback((index: number) => {
    setPlanningWaypoints((prev) => prev.filter((_, i) => i !== index))
  }, [])

  const handleMapClick = useCallback((ll: LatLon) => {
    setPlanningWaypoints((prev) => [...prev, ll])
  }, [])

  // --- Mission data ---
  const base = missionProp ?? (isDemo ? staticMission : LIVE_BASE)
  const mission: Mission = {
    ...base,
    name: phase === 'standby' ? 'SCOUT' : phase === 'planning' ? 'Planning…' : 'SAR Mission',
    state: phase.toUpperCase(),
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
