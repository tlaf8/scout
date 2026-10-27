import type { ReactNode } from 'react'
import { formatDate, formatTime } from '../format'
import { batteryTone, gpsLabel, gpsTone } from '../status'
import type { Mission, Tone } from '../types'
import { BatteryIcon, ChevronDownIcon, ClockIcon, GearIcon, GpsIcon, LinkIcon, LogoMark, PlaneIcon } from './Icons'
import './Header.css'

interface StatProps {
  icon: ReactNode
  label?: string
  value: string
  sub?: string
  tone?: Tone
  name: string
}

/** Icon plus either label/value (value coloured by tone) or value/sub-line. */
function HeaderStat({ icon, label, value, sub, tone, name }: StatProps) {
  return (
    <div className="header-stat" aria-label={name}>
      <span className={`header-stat-icon${tone ? ` tone-${tone}` : ''}`}>{icon}</span>
      <span className="header-stat-text">
        {label && <span className="header-label">{label}</span>}
        <span className={`header-stat-value num${label && tone ? ` tone-${tone}` : ''}`}>{value}</span>
        {sub && <span className="header-stat-sub num">{sub}</span>}
      </span>
    </div>
  )
}

export function Header({ mission }: { mission: Mission }) {
  const { uav } = mission
  return (
    <header className="header">
      <div className="brand">
        <LogoMark className="brand-logo" />
        <span className="brand-name">SCOUT</span>
        <span className="brand-sub">SAR GCS</span>
      </div>

      <div className="header-field header-mission">
        <span className="header-label">Mission</span>
        <span className="header-mission-name">
          {mission.name}
          <ChevronDownIcon />
        </span>
      </div>

      <div className="header-field">
        <span className="header-label">Mission State</span>
        <span className="state-pill">
          <span className="dot" />
          {mission.state}
        </span>
      </div>

      <div className="header-spacer" />

      <HeaderStat
        name="Time"
        icon={<ClockIcon />}
        value={formatTime(mission.now, mission.timeZone)}
        sub={formatDate(mission.now, mission.timeZone)}
      />
      <HeaderStat
        name="UAV link"
        icon={<LinkIcon />}
        label="UAV"
        value={uav.connected ? 'Connected' : 'Disconnected'}
        tone={uav.connected ? 'ok' : 'crit'}
      />
      <HeaderStat
        name="Battery"
        icon={<BatteryIcon level={uav.batteryPct / 100} />}
        value={`${uav.batteryPct}%`}
        sub={`${uav.batteryMinutes} min`}
        tone={batteryTone(uav.batteryPct)}
      />
      <HeaderStat name="GPS" icon={<GpsIcon />} label="GPS" value={gpsLabel(uav.gps.fix)} tone={gpsTone(uav.gps.fix)} />
      <HeaderStat name="Flight mode" icon={<PlaneIcon />} label="Mode" value={uav.mode} />

      <button type="button" className="icon-button header-settings" aria-label="Settings">
        <GearIcon />
      </button>
    </header>
  )
}
