import { useState } from 'react'
import { CameraPanel } from './components/CameraPanel'
import { DetectionPanel, type Decision } from './components/DetectionPanel'
import { EventsPanel } from './components/EventsPanel'
import { Header } from './components/Header'
import { Instruments } from './components/Instruments'
import { Sidebar } from './components/Sidebar'
import { MapPanel } from './map/MapPanel'
import { staticMission } from './mock/staticMission'
import type { Mission, Payload } from './types'
import { useTelemetry } from './useTelemetry'
import './App.css'

const LIVE_BASE: Mission = {
  name: 'SCOUT',
  state: 'STANDBY',
  now: new Date().toISOString(),
  timeZone: 'America/Edmonton',
  uav: staticMission.uav,   // overwritten by telemetry below
  payload: {
    rgb: { state: 'offline', resolution: '—', fps: 0 },
    thermal: { state: 'not-fitted' },
    detector: { state: 'unavailable' },
  },
  camera: staticMission.camera,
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

export default function App({ mission: missionProp }: { mission?: Mission }) {
  const telemetry = useTelemetry()
  const base = missionProp ?? (isDemo ? staticMission : LIVE_BASE)
  const mission: Mission = {
    ...base,
    now: new Date().toISOString(),
    uav: telemetry.uav,
    payload: isDemo ? base.payload : payloadFromConnection(telemetry.uav.connected),
    track: telemetry.track.length > 0 ? telemetry.track : base.track,
    detections: isDemo ? base.detections : [],
    events: telemetry.events.length > 0 ? telemetry.events : base.events,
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
            camera={mission.camera}
            track={mission.track}
            waypoints={mission.waypoints}
            detections={mission.detections.filter((d) => decisions[d.id] !== 'dismissed')}
            selectedId={detection?.id}
          />
        </div>

        <div className="right-column">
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
