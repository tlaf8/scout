import { formatDate, formatLat, formatLon, formatPercent, formatTime } from '../format'
import type { Detection } from '../types'
import {
  CheckIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ClockIcon,
  CloseIcon,
  PersonIcon,
  PinIcon,
  TargetIcon,
  ThermometerIcon,
  UncertaintyIcon,
} from './Icons'
import { ImageSlot } from './ImageSlot'
import './DetectionPanel.css'

export type Decision = 'pending' | 'confirmed' | 'dismissed'

interface Props {
  detections: Detection[]
  index: number
  onIndexChange: (index: number) => void
  decisions: Record<string, Decision>
  onDecide: (id: string, decision: Exclude<Decision, 'pending'>) => void
  timeZone: string
}

export function DetectionPanel({ detections, index, onIndexChange, decisions, onDecide, timeZone }: Props) {
  const detection = detections[index]
  const decision: Decision = detection ? (decisions[detection.id] ?? 'pending') : 'pending'
  const count = detections.length

  return (
    <section className="panel detection-panel" aria-label="Detection">
      <h2 className="panel-header">
        <TargetIcon className="icon tone-crit" />
        Detection
        <span className="panel-header-end">
          {decision === 'pending' && count > 0 && <span className="dot tone-crit" aria-label="Needs review" />}
          <span className="num dim">{count > 0 ? `${index + 1} of ${count}` : '0 of 0'}</span>
          <button
            type="button"
            className="icon-button"
            aria-label="Previous detection"
            disabled={index <= 0}
            onClick={() => onIndexChange(index - 1)}
          >
            <ChevronLeftIcon />
          </button>
          <button
            type="button"
            className="icon-button"
            aria-label="Next detection"
            disabled={index >= count - 1}
            onClick={() => onIndexChange(index + 1)}
          >
            <ChevronRightIcon />
          </button>
        </span>
      </h2>

      {!detection ? (
        <p className="detection-empty">No detections</p>
      ) : (
        <div className="detection-body">
          <div className="detection-title">
            <span className={`detection-badge ${detection.class === 'person' ? 'is-person' : 'is-heat'}`}>
              {detection.class === 'person' ? <PersonIcon /> : <ThermometerIcon />}
            </span>
            <h3>{detection.label}</h3>
            <div className="detection-confidence">
              <span className="num">{formatPercent(detection.confidence)}</span>
              <small>Confidence</small>
            </div>
          </div>

          <div className="detection-details">
            <ImageSlot
              src={detection.snapshotSrc}
              alt={`Snapshot of ${detection.label}`}
              className="detection-snapshot"
              placeholder={<div className="snapshot-placeholder">Snapshot</div>}
            />
            <dl className="detection-facts">
              <div>
                <PinIcon />
                <dt>Estimated position (WGS84)</dt>
                <dd className="num">
                  {formatLat(detection.estimatedPosition.lat)}
                  <br />
                  {formatLon(detection.estimatedPosition.lon)}
                </dd>
              </div>
              <div>
                <UncertaintyIcon />
                <dt>Uncertainty (95%)</dt>
                <dd className="num">
                  {detection.estimatedPosition.uncertaintyM !== undefined
                    ? `± ${detection.estimatedPosition.uncertaintyM} m`
                    : 'Not available'}
                </dd>
              </div>
              <div>
                <ClockIcon />
                <dt>Detected</dt>
                <dd className="num">
                  {formatDate(detection.capturedAt, timeZone)}&nbsp;&nbsp;{formatTime(detection.capturedAt, timeZone)}
                </dd>
              </div>
            </dl>
          </div>

          <div className="detection-actions">
            <button
              type="button"
              className="btn btn-primary"
              aria-pressed={decision === 'confirmed'}
              onClick={() => onDecide(detection.id, 'confirmed')}
            >
              <CheckIcon />
              {decision === 'confirmed' ? 'Target Confirmed' : 'Confirm Target'}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              aria-pressed={decision === 'dismissed'}
              onClick={() => onDecide(detection.id, 'dismissed')}
            >
              <CloseIcon />
              {decision === 'dismissed' ? 'Dismissed' : 'Dismiss'}
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
