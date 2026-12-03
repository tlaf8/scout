// Preset SAR search patterns, generated around a centre point.
import { destination } from './geometry'
import type { LatLon } from './types'

/** Point offset from centre by east/north metres. */
function offset(center: LatLon, eastM: number, northM: number): LatLon {
  const north = destination(center, 0, northM)
  return destination(north, 90, eastM)
}

/**
 * Order in which to fly parallel legs so a fixed-wing never has to turn tighter
 * than its minimum radius. Adjacent legs closer than the turn diameter are
 * interleaved (k−1, 2k−1, k−2, 2k−2, …): the aircraft loops wide and comes back for the
 * skipped leg — the overlapping-loop pattern used for fixed-wing camera search.
 */
export function legOrder(legs: number, spacingM: number, turnRadiusM: number): number[] {
  const minJump = Math.ceil((2 * turnRadiusM) / spacingM)   // legs needed to clear a full turn
  if (minJump <= 1) return Array.from({ length: legs }, (_, i) => i)
  const full = minJump                                        // hops are ≥ k legs = one turn diameter
  const order: number[] = []
  for (let start = 0; start < legs; ) {
    // Blocks of 2k legs; a short final block interleaves within itself
    // (smaller hops, so the loops overlap — still never an adjacent leg).
    const rest = legs - start
    // Fold a remainder of 1–3 legs into this block: on its own it could only hop to a neighbour.
    const size = rest - 2 * full < 4 ? rest : 2 * full
    const k = Math.floor(size / 2)
    // Pairs from the inside out (k−1, 2k−1), (k−2, 2k−2), … → hops of +k and −(k+1);
    // an odd final leg (2k) comes last, a hop of k from leg k.
    for (let j = k - 1; j >= 0; j--) order.push(start + j, start + j + k)
    if (size % 2 === 1) order.push(start + 2 * k)
    start += size
  }
  return order
}

/**
 * Lawnmower over a widthM × lengthM box: north–south legs spacingM apart,
 * flown in legOrder so turns respect turnRadiusM. Two waypoints per leg.
 */
export function parallelTrack(
  center: LatLon, widthM: number, lengthM: number, spacingM: number, turnRadiusM = 0,
): LatLon[] {
  const legs = Math.max(2, Math.floor(widthM / spacingM) + 1)
  const x0 = -((legs - 1) * spacingM) / 2
  const pts: LatLon[] = []
  legOrder(legs, spacingM, turnRadiusM).forEach((leg, n) => {
    const x = x0 + leg * spacingM
    const [a, b] = n % 2 === 0 ? [-lengthM / 2, lengthM / 2] : [lengthM / 2, -lengthM / 2]
    pts.push(offset(center, x, a), offset(center, x, b))
  })
  return pts
}

/** Expanding square from the centre: legs of 1, 1, 2, 2, 3, 3… × stepM. */
export function expandingSquare(center: LatLon, stepM: number, legs: number): LatLon[] {
  const dirs: [number, number][] = [[0, 1], [1, 0], [0, -1], [-1, 0]]
  let x = 0
  let y = 0
  const pts: LatLon[] = [center]
  for (let i = 0; i < legs; i++) {
    const len = Math.floor(i / 2 + 1) * stepM
    const [dx, dy] = dirs[i % 4]
    x += dx * len
    y += dy * len
    pts.push(offset(center, x, y))
  }
  return pts
}

/** Box around the area, closed back to the first corner. */
export function perimeter(center: LatLon, widthM: number, lengthM: number): LatLon[] {
  const w = widthM / 2
  const l = lengthM / 2
  const corners = [offset(center, -w, -l), offset(center, -w, l), offset(center, w, l), offset(center, w, -l)]
  return [...corners, corners[0]]
}

/** Move every point by the same lat/lon delta (used when dragging a whole route). */
export function translate(points: LatLon[], from: LatLon, to: LatLon): LatLon[] {
  const dLat = to.lat - from.lat
  const dLon = to.lon - from.lon
  return points.map((p) => ({ lat: p.lat + dLat, lon: p.lon + dLon }))
}

// Search profile (temporary values — keep in step with sim/mavlink_bridge.py).
export const SEARCH_ALT_M = 30
export const TURN_RADIUS_M = 61
/** Thermal camera swath at SEARCH_ALT_M: 7.68 mm sensor / 9.1 mm lens. */
export const SWATH_M = (SEARCH_ALT_M * 7.68) / 9.1
/** Leg spacing with 20 % side overlap between neighbouring swaths. */
export const LEG_SPACING_M = Math.round(SWATH_M * 0.8)

export interface Preset {
  id: string
  name: string
  description: string
  build: (center: LatLon) => LatLon[]
}

export const PRESETS: Preset[] = [
  {
    id: 'parallel',
    name: 'Parallel track',
    description: `200 × 300 m, ${LEG_SPACING_M} m legs, ${TURN_RADIUS_M} m turns`,
    build: (c) => parallelTrack(c, 200, 300, LEG_SPACING_M, TURN_RADIUS_M),
  },
  {
    id: 'expanding',
    name: 'Expanding square',
    description: 'From a last-known point, 150 m steps',
    build: (c) => expandingSquare(c, 150, 8),
  },
  {
    id: 'perimeter',
    name: 'Perimeter',
    description: '600 × 400 m box',
    build: (c) => perimeter(c, 600, 400),
  },
]
