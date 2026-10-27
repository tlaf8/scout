import type { LatLon } from './types'

const EARTH_RADIUS_M = 6_371_000
const rad = (deg: number) => (deg * Math.PI) / 180
const deg = (r: number) => (r * 180) / Math.PI

/** Point reached by travelling distanceM from start on the given bearing (great circle). */
export function destination(start: LatLon, bearingDeg: number, distanceM: number): LatLon {
  const d = distanceM / EARTH_RADIUS_M
  const b = rad(bearingDeg)
  const lat1 = rad(start.lat)
  const lon1 = rad(start.lon)
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(d) + Math.cos(lat1) * Math.sin(d) * Math.cos(b))
  const lon2 = lon1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(lat1), Math.cos(d) - Math.sin(lat1) * Math.sin(lat2))
  return { lat: deg(lat2), lon: deg(lon2) }
}

/** Closed ring for the fixed camera's ground footprint: a wedge ahead of the UAV along its heading. */
export function cameraFootprint(position: LatLon, headingDeg: number, halfFovDeg: number, rangeM: number, steps = 8): LatLon[] {
  const arc = Array.from({ length: steps + 1 }, (_, i) =>
    destination(position, headingDeg - halfFovDeg + (2 * halfFovDeg * i) / steps, rangeM),
  )
  return [position, ...arc, position]
}
