// Default SAR search pattern: a progressive figure-eight over a resizable search area.
import type { LatLon } from './types'

// Search profile (temporary values; keep in step with sim/mavlink_bridge.py).
export const SEARCH_ALT_M = 30
export const TURN_RADIUS_M = 40
/** RGB camera swath at SEARCH_ALT_M, assumed AR0234 (5.76 mm sensor width) with a 6 mm lens; camera not chosen yet. */
export const SWATH_M = (SEARCH_ALT_M * 5.76) / 6
/** Track spacing with 20 % side overlap between neighbouring swaths. */
export const LEG_SPACING_M = Math.round(SWATH_M * 0.8)
/** Upload limit is 200 items; leave room for home and takeoff. */
export const MAX_PATTERN_WAYPOINTS = 190

/** Axis-aligned search box: width runs east–west, length north–south. */
export interface SearchArea {
  center: LatLon
  widthM: number
  lengthM: number
}

const M_PER_DEG_LAT = 111_195
const mPerDegLon = (lat: number) => M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180)

/** Local east/north metres of p relative to center (flat-earth; fine at search-area scale). */
export function toLocal(center: LatLon, p: LatLon): { e: number; n: number } {
  return { e: (p.lon - center.lon) * mPerDegLon(center.lat), n: (p.lat - center.lat) * M_PER_DEG_LAT }
}

export function fromLocal(center: LatLon, e: number, n: number): LatLon {
  return { lat: center.lat + n / M_PER_DEG_LAT, lon: center.lon + e / mPerDegLon(center.lat) }
}

/** Corners SW, NW, NE, SE of the area. */
export function areaCorners(a: SearchArea): LatLon[] {
  const w = a.widthM / 2
  const l = a.lengthM / 2
  return [fromLocal(a.center, -w, -l), fromLocal(a.center, -w, l), fromLocal(a.center, w, l), fromLocal(a.center, w, -l)]
}

/**
 * Size of the figure-eight rows for a given turn radius (all turns ≥ radius, 10 % margin):
 * - rowStepM: distance between row centres; the loop joining two rows has diameter rowStepM.
 * - waveHeightM: peak-to-peak height of each wave; the end-of-row reversal loop has this diameter.
 * - minHalfWaveM: shortest half-wave whose crests still turn no tighter than the radius
 *   (a sine of amplitude a and half-wave λ has crest radius λ² / (π² a)).
 */
export function figureEightShape(turnRadiusM = TURN_RADIUS_M) {
  const rowStepM = 2 * turnRadiusM * 1.1
  const waveHeightM = rowStepM // rows touch: each row's crests meet the next row's troughs
  const minHalfWaveM = Math.PI * Math.sqrt(turnRadiusM * 1.1 * (waveHeightM / 2))
  return { rowStepM, waveHeightM, minHalfWaveM }
}

const SHAPE = figureEightShape()
/** Smallest box that fits one row with one crossing and its end loops. */
export const MIN_WIDTH_M = Math.ceil(SHAPE.waveHeightM + SHAPE.minHalfWaveM)
export const MIN_LENGTH_M = Math.ceil(SHAPE.waveHeightM)
export const MAX_SIDE_M = 5000

type Pt = { e: number; n: number }

/** Half-circle from a to b (same e), bulging east (side 1) or west (side -1). Excludes a and b. */
function endLoop(a: Pt, b: Pt, side: 1 | -1, steps: number): Pt[] {
  const r = Math.abs(b.n - a.n) / 2
  const mid = (a.n + b.n) / 2
  const th0 = a.n > mid ? Math.PI / 2 : -Math.PI / 2
  const sweep = side === 1 ? -2 * th0 : 2 * th0 // passes through 0 (east) or π (west)
  const out: Pt[] = []
  for (let i = 1; i < steps; i++) {
    const th = th0 + (sweep * i) / steps
    out.push({ e: a.e + r * Math.cos(th), n: mid + r * Math.sin(th) })
  }
  return out
}

function buildOverlappingEights(area: SearchArea, turnRadiusM: number, scale: number, perHalfWave: number): LatLon[] {
  const { rowStepM, waveHeightM, minHalfWaveM } = figureEightShape(turnRadiusM)
  // scale > 1 (only for very large areas) enlarges the whole pattern to save waypoints.
  const step = rowStepM * scale
  const amp = (waveHeightM * scale) / 2
  // Waves stop short of the box edge by the largest end-loop radius so the loops stay inside.
  const xW = -area.widthM / 2 + amp
  const xE = area.widthM / 2 - amp
  const span = Math.max(0, xE - xW)
  const halfWaves = Math.max(1, Math.floor(span / (minHalfWaveM * scale)))
  const rows = Math.max(1, Math.floor((area.lengthM - 2 * amp) / step) + 1)
  const y0 = -((rows - 1) * step) / 2 // centre the rows in the box

  // Two crossing waves per row: A = y − amp·cos(πks), B = y + amp·cos(πks).
  const wave = (row: number, kind: 'A' | 'B', eastward: boolean): Pt[] => {
    const n = halfWaves * perHalfWave
    const sign = kind === 'A' ? -1 : 1
    const pts: Pt[] = []
    for (let i = 0; i <= n; i++) {
      const s = eastward ? i / n : 1 - i / n
      pts.push({ e: xW + span * s, n: y0 + row * step + sign * amp * Math.cos(Math.PI * halfWaves * s) })
    }
    return pts
  }

  // Fly each row as a closed chain of figure-eights: east on one wave, around the
  // east end, west on the crossing wave; then one end loop up into the next row.
  // Rows alternate which wave goes first so every connecting loop is a full-width
  // edge of an eight (no extra turns between rows).
  const legs: { pts: Pt[]; eastward: boolean }[] = []
  for (let r = 0; r < rows; r++) {
    const first = r % 2 === 0 ? 'A' : 'B'
    legs.push({ pts: wave(r, first, true), eastward: true })
    legs.push({ pts: wave(r, first === 'A' ? 'B' : 'A', false), eastward: false })
  }

  const loopSteps = 5
  const route: Pt[] = [...legs[0].pts]
  for (let i = 1; i < legs.length; i++) {
    const prev = legs[i - 1]
    route.push(...endLoop(route[route.length - 1], legs[i].pts[0], prev.eastward ? 1 : -1, loopSteps))
    route.push(...legs[i].pts)
  }
  return route.map((p) => fromLocal(area.center, p.e, p.n))
}

/**
 * Area search with overlapping figure-eights: each row is two crossing waves
 * (a chain of figure-eights) closed by wide end loops, and rows touch.
 * Each row is flown completely (east, then back west) before moving up.
 * Sizes keep every turn at or above the turn radius; very large areas are
 * flown with proportionally larger loops to stay under the upload limit.
 */
export function figureEight(area: SearchArea, turnRadiusM = TURN_RADIUS_M): LatLon[] {
  let best: LatLon[] = []
  for (let scale = 1; scale < 50; scale *= 1.2) {
    for (const per of [4, 3, 2]) {
      best = buildOverlappingEights(area, turnRadiusM, scale, per)
      if (best.length <= MAX_PATTERN_WAYPOINTS) return best
    }
  }
  return best.slice(0, MAX_PATTERN_WAYPOINTS)
}

/**
 * Resize by dragging a handle. sx/sy ∈ {-1, 0, 1} say which edges the handle
 * moves (e.g. sx=1, sy=0 is the east edge); the opposite edges stay put.
 */
export function resizeArea(area: SearchArea, handle: { sx: number; sy: number }, to: LatLon): SearchArea {
  const p = toLocal(area.center, to)
  let x0 = -area.widthM / 2, x1 = area.widthM / 2
  let y0 = -area.lengthM / 2, y1 = area.lengthM / 2
  if (handle.sx === 1) x1 = Math.min(Math.max(p.e, x0 + MIN_WIDTH_M), x0 + MAX_SIDE_M)
  if (handle.sx === -1) x0 = Math.max(Math.min(p.e, x1 - MIN_WIDTH_M), x1 - MAX_SIDE_M)
  if (handle.sy === 1) y1 = Math.min(Math.max(p.n, y0 + MIN_LENGTH_M), y0 + MAX_SIDE_M)
  if (handle.sy === -1) y0 = Math.max(Math.min(p.n, y1 - MIN_LENGTH_M), y1 - MAX_SIDE_M)
  return { center: fromLocal(area.center, (x0 + x1) / 2, (y0 + y1) / 2), widthM: x1 - x0, lengthM: y1 - y0 }
}

/** Move every point by the same lat/lon delta (used when dragging a whole route). */
export function translate(points: LatLon[], from: LatLon, to: LatLon): LatLon[] {
  const dLat = to.lat - from.lat
  const dLon = to.lon - from.lon
  return points.map((p) => ({ lat: p.lat + dLat, lon: p.lon + dLon }))
}

export interface Preset {
  id: string
  name: string
  description: string
  size: { widthM: number; lengthM: number }
  build: (area: SearchArea) => LatLon[]
}

export const PRESETS: Preset[] = [
  {
    id: 'figure8',
    name: 'Overlapping figure-eights',
    description: 'Rows of figure-eights with wide turns. Drag the box to move or resize it.',
    size: { widthM: 1200, lengthM: 600 },
    build: (area) => figureEight(area),
  },
]
