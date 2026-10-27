import { useState } from 'react'
import { formatTime } from '../format'
import type { MissionEvent } from '../types'
import { EventsIcon } from './Icons'
import './EventsPanel.css'

interface Props {
  events: MissionEvent[]
  timeZone: string
  /** Time of the event to highlight, e.g. the selected detection. */
  highlightTime?: string
}

type Filter = 'all' | 'alerts'

export function EventsPanel({ events, timeZone, highlightTime }: Props) {
  const [filter, setFilter] = useState<Filter>('all')
  const shown = filter === 'all' ? events : events.filter((e) => e.tone !== 'ok')

  return (
    <section className="panel events-panel" aria-label="Mission events">
      <h2 className="panel-header">
        <EventsIcon />
        Mission Events
        <span className="panel-header-end">
          <select
            className="events-filter"
            aria-label="Event filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value as Filter)}
          >
            <option value="all">All Events</option>
            <option value="alerts">Warnings &amp; Alerts</option>
          </select>
        </span>
      </h2>
      <ul className="events-list">
        {shown.map((e) => (
          <li key={e.id} className={`events-row${e.time === highlightTime ? ' is-highlighted' : ''}`}>
            <span className={`dot tone-${e.tone}`} />
            <time className="num dim" dateTime={e.time}>
              {formatTime(e.time, timeZone)}
            </time>
            <span>{e.message}</span>
          </li>
        ))}
      </ul>
    </section>
  )
}
