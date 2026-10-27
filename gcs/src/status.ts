import type { Tone, UavStatus } from './types'

// Provisional thresholds; see "TBD" in docs/gcs-requirements.md.
export const BATTERY_WARN_PCT = 30
export const BATTERY_CRITICAL_PCT = 15

export function batteryTone(pct: number): Tone {
  if (pct <= BATTERY_CRITICAL_PCT) return 'crit'
  if (pct <= BATTERY_WARN_PCT) return 'warn'
  return 'ok'
}

const GPS_TONE: Record<UavStatus['gps']['fix'], Tone> = { ok: 'ok', degraded: 'warn', lost: 'crit' }
const GPS_LABEL: Record<UavStatus['gps']['fix'], string> = { ok: 'Good', degraded: 'Degraded', lost: 'No fix' }
const LINK_TONE: Record<UavStatus['link']['quality'], Tone> = { good: 'ok', weak: 'warn', lost: 'crit' }
const LINK_LABEL: Record<UavStatus['link']['quality'], string> = { good: 'Good', weak: 'Weak', lost: 'Lost' }

export const gpsTone = (fix: UavStatus['gps']['fix']) => GPS_TONE[fix]
export const gpsLabel = (fix: UavStatus['gps']['fix']) => GPS_LABEL[fix]
export const linkTone = (q: UavStatus['link']['quality']) => LINK_TONE[q]
export const linkLabel = (q: UavStatus['link']['quality']) => LINK_LABEL[q]
