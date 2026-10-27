import type { ReactNode } from 'react'
import { formatLat, formatLon, toKmh } from '../format'
import { batteryTone, gpsLabel, gpsTone, linkLabel, linkTone } from '../status'
import type { Payload, Tone, UavStatus } from '../types'
import {
  AltitudeIcon,
  BatteryIcon,
  CameraIcon,
  ChevronDownIcon,
  EyeOffIcon,
  GpsIcon,
  PinIcon,
  ScanIcon,
  SignalIcon,
  SpeedIcon,
  ThermometerIcon,
} from './Icons'
import './Sidebar.css'

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="side-section" open>
      <summary className="side-section-title">
        {title}
        <ChevronDownIcon />
      </summary>
      <div className="side-items">{children}</div>
    </details>
  )
}

interface ItemProps {
  icon: ReactNode
  iconTone?: Tone
  label: string
  value: ReactNode
  valueTone?: Tone
  sub?: string
  action?: ReactNode
}

function Item({ icon, iconTone, label, value, valueTone, sub, action }: ItemProps) {
  return (
    <div className="side-item">
      <span className={`side-item-icon${iconTone ? ` tone-${iconTone}` : ''}`}>{icon}</span>
      <div className="side-item-text">
        <span className="side-item-label">{label}</span>
        <span className={`side-item-value num${valueTone ? ` tone-${valueTone}` : ''}`}>{value}</span>
        {sub && <span className="side-item-sub num">{sub}</span>}
      </div>
      {action}
    </div>
  )
}

function StatusValue({ tone, text }: { tone: Tone; text: string }) {
  return (
    <span className={`side-status tone-${tone}`}>
      <span className="dot" />
      {text}
    </span>
  )
}

export function Sidebar({ uav, payload }: { uav: UavStatus; payload: Payload }) {
  const bars = uav.link.quality === 'good' ? 4 : uav.link.quality === 'weak' ? 2 : 0

  return (
    <aside className="panel sidebar" aria-label="UAV status">
      <Section title="UAV Status">
        <Item
          icon={<BatteryIcon level={uav.batteryPct / 100} />}
          iconTone={batteryTone(uav.batteryPct)}
          label="Battery"
          value={`${uav.batteryPct}%`}
          sub={`${uav.batteryMinutes} min est.`}
        />
        <Item
          icon={<GpsIcon />}
          iconTone={gpsTone(uav.gps.fix)}
          label="GPS"
          value={gpsLabel(uav.gps.fix)}
          valueTone={gpsTone(uav.gps.fix)}
          sub={`± ${uav.gps.accuracyM} m (HDOP ${uav.gps.hdop})`}
        />
        <Item
          icon={<PinIcon />}
          label="Position"
          value={
            <>
              {formatLat(uav.position.lat)}
              <br />
              {formatLon(uav.position.lon)}
            </>
          }
        />
        <Item icon={<AltitudeIcon />} label="Altitude AGL" value={`${uav.altitudeAglM} m`} />
        <Item
          icon={<SpeedIcon />}
          label="Ground Speed"
          value={`${uav.groundSpeedMps} m/s`}
          sub={`(${toKmh(uav.groundSpeedMps)} km/h)`}
        />
        <Item
          icon={<SignalIcon bars={bars} />}
          iconTone={linkTone(uav.link.quality)}
          label="Telemetry Link"
          value={linkLabel(uav.link.quality)}
          valueTone={linkTone(uav.link.quality)}
          sub={`${uav.link.latencyMs} ms`}
        />
      </Section>

      <Section title="Payload">
        <Item
          icon={<CameraIcon />}
          label="RGB Camera"
          value={
            <StatusValue
              tone={payload.rgb.state === 'streaming' ? 'ok' : payload.rgb.state === 'stale' ? 'warn' : 'crit'}
              text={payload.rgb.state === 'streaming' ? 'Streaming' : payload.rgb.state === 'stale' ? 'Stale' : 'Offline'}
            />
          }
        />
        <Item
          icon={<ThermometerIcon />}
          label="Thermal (LWIR)"
          value={
            payload.thermal.state === 'not-fitted' ? (
              <span className="dim">Not fitted</span>
            ) : (
              <StatusValue tone="ok" text={payload.thermal.state === 'active' ? 'Active' : 'Available'} />
            )
          }
          action={
            <span className="side-item-action" title="Thermal overlay hidden">
              <EyeOffIcon />
            </span>
          }
        />
        <Item
          icon={<ScanIcon />}
          label="AI Detection"
          value={
            <StatusValue
              tone={payload.detector.state === 'unavailable' ? 'crit' : 'ok'}
              text={payload.detector.state === 'unavailable' ? 'Unavailable' : payload.detector.state === 'running' ? 'Running' : 'Ready'}
            />
          }
        />
      </Section>
    </aside>
  )
}
