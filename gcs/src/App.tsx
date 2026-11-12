import { useState } from 'react'
import { CameraPanel } from './components/CameraPanel'
import { DetectionPanel, type Decision } from './components/DetectionPanel'
import { EventsPanel } from './components/EventsPanel'
import { Header } from './components/Header'
import { Instruments } from './components/Instruments'
import { Sidebar } from './components/Sidebar'
import { MapPanel } from './map/MapPanel'
import { staticMission } from './mock/staticMission'
import type { Mission } from './types'
import { useTelemetry } from './useTelemetry'
import './App.css'

export default function App({ mission: missionProp }: { mission?: Mission }) {
  const telemetry = useTelemetry()
  const base = missionProp ?? staticMission
  const mission: Mission = {
    ...base,
    now: new Date().toISOString(),
    uav: telemetry.uav,
    track: telemetry.track.length > 0 ? telemetry.track : base.track,
    events: telemetry.events.length > 0
      ? [...base.events, ...telemetry.events]
      : base.events,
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
