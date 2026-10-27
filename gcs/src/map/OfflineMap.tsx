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

export function OfflineMap({ uav, camera, track, waypoints, detections, selectedId, ref }: OfflineMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const targetLabelRef = useRef<Marker | null>(null)
  const [status, setStatus] = useState<'checking' | 'ready' | 'missing'>('checking')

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
      // Frame the whole mission, leaving room for the overlaid legend and controls.
      const points = [uav.position, ...track, ...detections.map((d) => d.estimatedPosition)]
      const lats = points.map((p) => p.lat)
      const lons = points.map((p) => p.lon)
      const map = new MapLibreMap({
        container: containerRef.current,
        style: offlineStyle(origin),
        bounds: [
          [Math.min(...lons), Math.min(...lats)],
          [Math.max(...lons), Math.max(...lats)],
        ],
        fitBoundsOptions: { padding: { top: 60, bottom: 40, left: 190, right: 70 } },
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

        new Marker({ element: uavElement(uav.headingDeg) }).setLngLat(coord(uav.position)).addTo(map)
        const selected = detections.find((d) => d.id === selectedId)
        if (selected) {
          targetLabelRef.current = new Marker({ element: targetLabelElement(), anchor: 'left', offset: [22, 0] })
            .setLngLat(coord(selected.estimatedPosition))
            .addTo(map)
        }
      })
    })

    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
      targetLabelRef.current = null
    }
    // The static data is fixed for the lifetime of the map; selection is handled below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Follow the selected detection.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !map.isStyleLoaded()) return
    ;(map.getSource('targets') as GeoJSONSource | undefined)?.setData(targetData(detections, selectedId))
    const selected = detections.find((d) => d.id === selectedId)
    if (selected) targetLabelRef.current?.setLngLat(coord(selected.estimatedPosition))
  }, [detections, selectedId])

  return (
    <div className="offline-map">
      <div ref={containerRef} className="offline-map-canvas" />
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
