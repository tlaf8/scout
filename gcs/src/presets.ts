// Default SAR search pattern: a progressive figure-eight over a resizable search area.
import type { LatLon } from './types'

// Search profile (temporary values — keep in step with sim/mavlink_bridge.py).
export const SEARCH_ALT_M = 30
export const TURN_RADIUS_M = 61
/** Thermal camera swath at SEARCH_ALT_M: 7.68 mm sensor / 9.1 mm lens. */
export const SWATH_M = (SEARCH_ALT_M * 7.68) / 9.1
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

export const MIN_WIDTH_M = 150 // narrower and the loop tips would need a turn under TURN_RADIUS_M
export const MIN_LENGTH_M = 100
export const MAX_SIDE_M = 5000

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
 * Shape of one figure-eight (lemniscate of Gerono): x = A·cos t, y = (B/2)·sin 2t.
 * A is half the area width. The tightest turn is at the tips, radius B²/A, so
 * B is chosen to keep that above the aircraft's turn radius (with 15 % margin).
 */
export function figureEightShape(widthM: number, turnRadiusM = TURN_RADIUS_M) {
  const a = widthM / 2
  const b = Math.sqrt(turnRadiusM * a) * 1.15
  return { a, b, tipRadiusM: (b * b) / a }
}

/**
 * Progressive figure-eight: repeated lemniscates whose centre advances steadily
 * north through the area, so successive loops overlap and sweep it end to end.
 */
export function figureEight(
  area: SearchArea, turnRadiusM = TURN_RADIUS_M, advanceM = 2 * LEG_SPACING_M, perLoop = 12,
): LatLon[] {
  const { a, b } = figureEightShape(area.widthM, turnRadiusM)
  const travel = Math.max(0, area.lengthM - b) // distance the loop centre moves
  let loops = Math.max(1, Math.ceil(travel / advanceM) + 1)
  loops = Math.min(loops, Math.floor((MAX_PATTERN_WAYPOINTS - 1) / perLoop)) // large areas: wider advance
  const steps = loops * perLoop
  const pts: LatLon[] = []
  for (let i = 0; i <= steps; i++) {
    const t = (2 * Math.PI * i) / perLoop
    const progress = travel * (i / steps) - travel / 2
    pts.push(fromLocal(area.center, a * Math.cos(t), (b / 2) * Math.sin(2 * t) + progress))
  }
  return pts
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
    name: 'Progressive figure-eight',
    description: 'Overlapping loops sweep the area. Drag the box to move or resize it.',
    size: { widthM: 400, lengthM: 500 },
    build: (area) => figureEight(area),
  },
]
