// Preset SAR search patterns, generated around a centre point.
// Sizes suit a fixed-wing at ~23 m/s: legs are spaced 100 m apart because the
// aircraft cannot turn tighter than ~50 m radius.
import { destination } from './geometry'
import type { LatLon } from './types'

/** Point offset from centre by east/north metres. */
function offset(center: LatLon, eastM: number, northM: number): LatLon {
  const north = destination(center, 0, northM)
  return destination(north, 90, eastM)
}

/** Lawnmower: parallel north–south legs across a widthM × lengthM box. */
export function parallelTrack(center: LatLon, widthM: number, lengthM: number, spacingM: number): LatLon[] {
  const legs = Math.max(2, Math.floor(widthM / spacingM) + 1)
  const x0 = -((legs - 1) * spacingM) / 2
  const pts: LatLon[] = []
  for (let i = 0; i < legs; i++) {
    const x = x0 + i * spacingM
    const [a, b] = i % 2 === 0 ? [-lengthM / 2, lengthM / 2] : [lengthM / 2, -lengthM / 2]
    pts.push(offset(center, x, a), offset(center, x, b))
  }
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
    description: '600 × 500 m, legs 100 m apart',
    build: (c) => parallelTrack(c, 600, 500, 100),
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
