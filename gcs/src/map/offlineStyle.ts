// Offline basemap: OpenStreetMap vector tiles (Protomaps build, ODbL) served from gcs/public/map/,
// downloaded by scripts/fetch-calgary-map.sh. Nothing here may reference the internet.
import { layers, namedFlavor } from '@protomaps/basemaps'
import type { StyleSpecification } from 'maplibre-gl'
import type { LatLon } from '../types'

/** [west, south], [east, north]; must match BBOX in scripts/fetch-calgary-map.sh. */
export const OFFLINE_MAP_BOUNDS: [[number, number], [number, number]] = [
  [-114.32, 50.84],
  [-113.86, 51.21],
]
export const OFFLINE_MAP_FILE = '/map/calgary.pmtiles'
export const OFFLINE_MAP_MAX_ZOOM = 15 // data zoom; MapLibre overzooms beyond this

export function offlineStyle(origin: string): StyleSpecification {
  return {
    version: 8,
    glyphs: `${origin}/map/fonts/{fontstack}/{range}.pbf`,
    sprite: `${origin}/map/sprites/v4/dark`,
    sources: {
      protomaps: {
        type: 'vector',
        url: `pmtiles://${origin}${OFFLINE_MAP_FILE}`,
        attribution: '© OpenStreetMap contributors · Protomaps',
      },
    },
    layers: layers('protomaps', namedFlavor('dark'), { lang: 'en' }) as StyleSpecification['layers'],
  }
}

export function isInsideOfflineArea(p: LatLon): boolean {
  const [[west, south], [east, north]] = OFFLINE_MAP_BOUNDS
  return p.lon >= west && p.lon <= east && p.lat >= south && p.lat <= north
}

/** True when the downloaded map file is present (checks the PMTiles header, not just HTTP 200). */
export async function offlineMapAvailable(origin: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}${OFFLINE_MAP_FILE}`, { headers: { Range: 'bytes=0-6' } })
    if (!res.ok) return false
    const magic = new TextDecoder().decode(await res.arrayBuffer()).slice(0, 7)
    return magic === 'PMTiles'
  } catch {
    return false
  }
}
