import type { Feature, FeatureCollection } from 'geojson'
import { addProtocol, Map as MapLibreMap, Marker, ScaleControl, type GeoJSONSource } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Protocol } from 'pmtiles'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { cameraFootprint } from '../geometry'
import type { Detection, LatLon } from '../types'
import { OFFLINE_MAP_BOUNDS, offlineMapAvailable, offlineStyle } from './offlineStyle'

export interface MapHandle {
  zoomIn(): void
  zoomOut(): void
  resetNorth(): void
}

export interface OfflineMapProps {
  uav: { position: LatLon; headingDeg: number }
  camera: { halfFovDeg: number; rangeM: number }
  track: LatLon[]
  waypoints: LatLon[]
  detections: Detection[]
  selectedId?: string
  /** Orange in-progress waypoints shown while in planning mode. */
  planningWaypoints?: LatLon[]
  /** True while the user is placing waypoints; cursor becomes crosshair. */
  planning?: boolean
  /** Called with the clicked map coordinate when planning is true. */
  onMapClick?: (ll: LatLon) => void
  ref?: Ref<MapHandle>
}

let protocolRegistered = false
function registerPmtilesProtocol() {
  if (protocolRegistered) return
  addProtocol('pmtiles', new Protocol().tile)
  protocolRegistered = true
}

const coord = (p: LatLon): [number, number] => [p.lon, p.lat]

function point(p: LatLon, properties: Record<string, unknown> = {}): Feature {
  return { type: 'Feature', properties, geometry: { type: 'Point', coordinates: coord(p) } }
}

function collection(features: Feature[]): FeatureCollection {
  return { type: 'FeatureCollection', features }
}

function emptyCollection(): FeatureCollection {
  return { type: 'FeatureCollection', features: [] }
}

function targetData(detections: Detection[], selectedId?: string) {
  return collection(detections.map((d) => point(d.estimatedPosition, { selected: d.id === selectedId })))
}

function uavElement(headingDeg: number): HTMLElement {
  const el = document.createElement('div')
  el.className = 'map-uav'
  el.innerHTML =
    `<svg viewBox="0 0 24 24" style="transform: rotate(${headingDeg}deg)"><path d="M12 2v20M12 9 3 13v2l9-2 9 2v-2l-9-4ZM9 21l3-1 3 1"/></svg>` +
    '<span class="map-tag map-tag-uav">UAV</span>'
  return el
}

function targetLabelElement(): HTMLElement {
  const el = document.createElement('div')
  el.className = 'map-tag map-tag-target'
  el.textContent = 'Target'
  return el
}

export function OfflineMap({
  uav,
  camera,
  track,
  waypoints,
  detections,
  selectedId,
  planningWaypoints,
  planning,
  onMapClick,
  ref,
}: OfflineMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const uavMarkerRef = useRef<Marker | null>(null)
  const targetLabelRef = useRef<Marker | null>(null)
  const [status, setStatus] = useState<'checking' | 'ready' | 'missing'>('checking')
  // Set to true inside the map 'load' callback — only then are our GeoJSON sources available.
  // Using state (not a ref) so React re-runs dependent effects after the map finishes loading.
  const [mapLoaded, setMapLoaded] = useState(false)

  useImperativeHandle(ref, () => ({
    zoomIn: () => mapRef.current?.zoomIn(),
    zoomOut: () => mapRef.current?.zoomOut(),
    resetNorth: () => mapRef.current?.resetNorth(),
  }))

  // Create the map once the offline data is confirmed present.
  useEffect(() => {
    let cancelled = false
    const origin = window.location.origin

    offlineMapAvailable(origin).then((available) => {
      if (cancelled || !containerRef.current) return
      if (!available) {
        setStatus('missing')
        return
      }
      setStatus('ready')
      registerPmtilesProtocol()

      const [[west, south], [east, north]] = OFFLINE_MAP_BOUNDS
      const points = [uav.position, ...track, ...detections.map((d) => d.estimatedPosition)]
      const lats = points.map((p) => p.lat)
      const lons = points.map((p) => p.lon)
      const latSpread = Math.max(...lats) - Math.min(...lats)
      const lonSpread = Math.max(...lons) - Math.min(...lons)
      const hasSpread = latSpread > 0.005 || lonSpread > 0.005
      const map = new MapLibreMap({
        container: containerRef.current,
        style: offlineStyle(origin),
        // Single-point bounds collapse to max zoom; use center+zoom when no spread.
        ...(hasSpread
          ? {
              bounds: [
                [Math.min(...lons), Math.min(...lats)],
                [Math.max(...lons), Math.max(...lats)],
              ] as [[number, number], [number, number]],
              fitBoundsOptions: { padding: { top: 60, bottom: 40, left: 190, right: 70 } },
            }
          : { center: [lons[0], lats[0]] as [number, number], zoom: 14 }),
        minZoom: 10,
        maxZoom: 18,
        maxBounds: [
          [west - 0.1, south - 0.1],
          [east + 0.1, north + 0.1],
        ],
        attributionControl: { compact: true },
      })
      mapRef.current = map
      map.addControl(new ScaleControl({ unit: 'metric', maxWidth: 140 }), 'bottom-left')

      map.on('load', () => {
        const footprint = cameraFootprint(uav.position, uav.headingDeg, camera.halfFovDeg, camera.rangeM)
        map.addSource('footprint', {
          type: 'geojson',
          data: collection([
            { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [footprint.map(coord)] } },
          ]),
        })
        map.addSource('track', {
          type: 'geojson',
          data: collection([
            { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: track.map(coord) } },
          ]),
        })
        map.addSource('waypoints', { type: 'geojson', data: collection(waypoints.map((w) => point(w))) })
        map.addSource('targets', { type: 'geojson', data: targetData(detections, selectedId) })
        // Planning mode sources
        map.addSource('planning-route', {
          type: 'geojson',
          data: emptyCollection(),
        })
        map.addSource('planning-waypoints', {
          type: 'geojson',
          data: emptyCollection(),
        })

        map.addLayer({ id: 'footprint-fill', type: 'fill', source: 'footprint', paint: { 'fill-color': '#2d7ff9', 'fill-opacity': 0.28 } })
        map.addLayer({ id: 'footprint-line', type: 'line', source: 'footprint', paint: { 'line-color': '#5aa0ff', 'line-width': 1, 'line-opacity': 0.7 } })
        map.addLayer({
          id: 'track',
          type: 'line',
          source: 'track',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#2d7ff9', 'line-width': 2.5, 'line-dasharray': [2, 2] },
        })
        map.addLayer({
          id: 'waypoints',
          type: 'circle',
          source: 'waypoints',
          paint: { 'circle-radius': 5, 'circle-color': '#0b1424', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 },
        })
        // Planning route line (orange dashed)
        map.addLayer({
          id: 'planning-route-line',
          type: 'line',
          source: 'planning-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#f97316', 'line-width': 2, 'line-dasharray': [3, 2] },
        })
        // Planning waypoints (orange circles)
        map.addLayer({
          id: 'planning-waypoints-circle',
          type: 'circle',
          source: 'planning-waypoints',
          paint: {
            'circle-radius': 6,
            'circle-color': '#f97316',
            'circle-stroke-color': '#fff',
            'circle-stroke-width': 2,
          },
        })
        map.addLayer({
          id: 'targets-halo',
          type: 'circle',
          source: 'targets',
          paint: {
            'circle-radius': ['case', ['get', 'selected'], 28, 14],
            'circle-color': '#ef4444',
            'circle-opacity': ['case', ['get', 'selected'], 0.18, 0.1],
          },
        })
        map.addLayer({
          id: 'targets-ring',
          type: 'circle',
          source: 'targets',
          paint: {
            'circle-radius': ['case', ['get', 'selected'], 14, 8],
            'circle-color': 'rgba(0,0,0,0)',
            'circle-stroke-color': '#ef4444',
            'circle-stroke-width': 2.5,
            'circle-stroke-opacity': ['case', ['get', 'selected'], 1, 0.6],
          },
        })
        map.addLayer({
          id: 'targets-core',
          type: 'circle',
          source: 'targets',
          paint: { 'circle-radius': ['case', ['get', 'selected'], 5, 3], 'circle-color': '#ef4444' },
        })

        uavMarkerRef.current = new Marker({ element: uavElement(uav.headingDeg) })
          .setLngLat(coord(uav.position))
          .addTo(map)

        const selected = detections.find((d) => d.id === selectedId)
        if (selected) {
          targetLabelRef.current = new Marker({ element: targetLabelElement(), anchor: 'left', offset: [22, 0] })
            .setLngLat(coord(selected.estimatedPosition))
            .addTo(map)
        }

        // All GeoJSON sources are now registered — effects guarded by mapLoaded can run.
        setMapLoaded(true)
      })
    })

    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
      uavMarkerRef.current = null
      targetLabelRef.current = null
      setMapLoaded(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Update UAV marker position and heading.
  useEffect(() => {
    const marker = uavMarkerRef.current
    if (!marker) return
    marker.setLngLat(coord(uav.position))
    const svg = marker.getElement().querySelector('svg') as SVGElement | null
    if (svg) svg.style.transform = `rotate(${uav.headingDeg}deg)`
  }, [uav.position.lat, uav.position.lon, uav.headingDeg])

  // Update track.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    ;(map.getSource('track') as GeoJSONSource | undefined)?.setData(
      collection([{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: track.map(coord) } }])
    )
  }, [track, mapLoaded])

  // Update confirmed waypoints.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    ;(map.getSource('waypoints') as GeoJSONSource | undefined)?.setData(collection(waypoints.map((w) => point(w))))
  }, [waypoints, mapLoaded])

  // Update planning waypoints and route line.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    const pts = planningWaypoints ?? []
    ;(map.getSource('planning-waypoints') as GeoJSONSource | undefined)?.setData(collection(pts.map((w) => point(w))))
    ;(map.getSource('planning-route') as GeoJSONSource | undefined)?.setData(
      pts.length >= 2
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(coord) } }
        : emptyCollection()
    )
  }, [planningWaypoints, mapLoaded])

  // Follow the selected detection.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    ;(map.getSource('targets') as GeoJSONSource | undefined)?.setData(targetData(detections, selectedId))
    const selected = detections.find((d) => d.id === selectedId)
    if (selected) targetLabelRef.current?.setLngLat(coord(selected.estimatedPosition))
  }, [detections, selectedId, mapLoaded])

  // Click handler for planning mode.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded || !planning) return
    const onClick = (e: { lngLat: { lat: number; lng: number } }) => {
      onMapClick?.({ lat: e.lngLat.lat, lon: e.lngLat.lng })
    }
    map.on('click', onClick)
    return () => { map.off('click', onClick) }
  }, [planning, onMapClick, mapLoaded])

  return (
    <div className="offline-map">
      <div
        ref={containerRef}
        className={`offline-map-canvas${planning ? ' planning-cursor' : ''}`}
      />
      {status === 'missing' && (
        <div className="offline-map-missing">
          <strong>Offline map data not found</strong>
          <span>
            Run <code>gcs/scripts/fetch-calgary-map.sh</code> once while online, then reload.
          </span>
        </div>
      )}
    </div>
  )
}
