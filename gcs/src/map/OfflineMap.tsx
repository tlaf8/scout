import type { Feature, FeatureCollection } from 'geojson'
import { addProtocol, Map as MapLibreMap, Marker, ScaleControl, type GeoJSONSource, type MapMouseEvent } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
import { Protocol } from 'pmtiles'
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react'
import { areaCorners, fromLocal, resizeArea, translate, type SearchArea } from '../presets'
import { HOME_SVG } from './homeIcon'
import type { Detection, LatLon } from '../types'
import { OFFLINE_MAP_BOUNDS, offlineMapAvailable, offlineStyle } from './offlineStyle'

export interface MapHandle {
  zoomIn(): void
  zoomOut(): void
  resetNorth(): void
}

export interface OfflineMapProps {
  uav: { position: LatLon; headingDeg: number }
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
  /** Called while dragging a planning waypoint (or the whole route) in planning mode. */
  onPlanningWaypointsChange?: (waypoints: LatLon[]) => void
  /** Takeoff/landing (home) point; hidden when unknown. */
  home?: LatLon | null
  /** When true the home marker can be dragged; the drop point is passed to onHomeDrop. */
  homeDraggable?: boolean
  onHomeClick?: () => void
  onHomeDrop?: (ll: LatLon) => void
  /** Resizable search box for a generated pattern (planning only). While set, the route is
   *  regenerated from the box: drag inside to move it, drag an edge or corner to resize. */
  searchArea?: SearchArea | null
  onSearchAreaChange?: (area: SearchArea) => void
  /** Called with the map centre after load and after every pan/zoom. */
  onCenterChange?: (ll: LatLon) => void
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

function homeElement(): HTMLElement {
  const el = document.createElement('button')
  el.type = 'button'
  el.className = 'map-home'
  el.setAttribute('aria-label', 'Takeoff / landing point')
  el.title = 'Takeoff / landing point: click to move'
  el.innerHTML = HOME_SVG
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
  track,
  waypoints,
  detections,
  selectedId,
  planningWaypoints,
  planning,
  onMapClick,
  onPlanningWaypointsChange,
  home,
  homeDraggable,
  onHomeClick,
  onHomeDrop,
  onCenterChange,
  searchArea,
  onSearchAreaChange,
  ref,
}: OfflineMapProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const uavMarkerRef = useRef<Marker | null>(null)
  const targetLabelRef = useRef<Marker | null>(null)
  const [status, setStatus] = useState<'checking' | 'ready' | 'missing'>('checking')
  // Set to true inside the map 'load' callback; only then are our GeoJSON sources available.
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
        map.addSource('search-area', { type: 'geojson', data: emptyCollection() })
        map.addSource('search-area-handles', { type: 'geojson', data: emptyCollection() })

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
        // Search box: faint fill (also the 'move' grab area) and a dashed outline.
        map.addLayer({
          id: 'search-area-fill',
          type: 'fill',
          source: 'search-area',
          paint: { 'fill-color': '#3b7dff', 'fill-opacity': 0.08 },
        })
        map.addLayer({
          id: 'search-area-line',
          type: 'line',
          source: 'search-area',
          paint: { 'line-color': '#3b7dff', 'line-width': 1.5, 'line-dasharray': [4, 3] },
        })
        // Wide invisible line so the route is easy to grab and drag.
        map.addLayer({
          id: 'planning-route-hit',
          type: 'line',
          source: 'planning-route',
          layout: { 'line-cap': 'round', 'line-join': 'round' },
          paint: { 'line-color': '#000', 'line-width': 16, 'line-opacity': 0 },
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
          id: 'search-area-handles',
          type: 'circle',
          source: 'search-area-handles',
          paint: {
            'circle-radius': 7,
            'circle-color': '#ffffff',
            'circle-stroke-color': '#0154f7',
            'circle-stroke-width': 3,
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

        // All GeoJSON sources are now registered, so effects guarded by mapLoaded can run.
        setMapLoaded(true)
      })
    })

    return () => {
      cancelled = true
      mapRef.current?.remove()
      mapRef.current = null
      uavMarkerRef.current = null
      targetLabelRef.current = null
      homeMarkerRef.current = null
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

  // Report the visible centre so presets can be dropped where the operator is looking.
  const centerCbRef = useRef(onCenterChange)
  centerCbRef.current = onCenterChange
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    const report = () => {
      const c = map.getCenter()
      centerCbRef.current?.({ lat: c.lat, lon: c.lng })
    }
    report()
    map.on('moveend', report)
    return () => { map.off('moveend', report) }
  }, [mapLoaded])

  // Home marker: created when home is first known, kept in step with telemetry.
  const homeMarkerRef = useRef<Marker | null>(null)
  const homeCbRef = useRef({ onHomeClick, onHomeDrop })
  homeCbRef.current = { onHomeClick, onHomeDrop }
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    if (!home) {
      homeMarkerRef.current?.remove()
      homeMarkerRef.current = null
      return
    }
    if (!homeMarkerRef.current) {
      const el = homeElement()
      el.addEventListener('click', (e) => { e.stopPropagation(); homeCbRef.current.onHomeClick?.() })
      const marker = new Marker({ element: el }).setLngLat(coord(home)).addTo(map)
      marker.on('dragend', () => {
        const { lng, lat } = marker.getLngLat()
        homeCbRef.current.onHomeDrop?.({ lat, lon: lng })
      })
      homeMarkerRef.current = marker
    } else if (!homeMarkerRef.current.isDraggable()) {
      homeMarkerRef.current.setLngLat(coord(home))
    }
  }, [home?.lat, home?.lon, mapLoaded])

  useEffect(() => {
    const marker = homeMarkerRef.current
    if (!marker) return
    marker.setDraggable(!!homeDraggable)
    marker.getElement().classList.toggle('map-home-moving', !!homeDraggable)
    if (!homeDraggable && home) marker.setLngLat(coord(home)) // snap back if cancelled
  }, [homeDraggable, home?.lat, home?.lon, mapLoaded])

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
    ;(map.getSource('planning-waypoints') as GeoJSONSource | undefined)?.setData(
      collection(pts.map((w, idx) => point(w, { idx })))
    )
    ;(map.getSource('planning-route') as GeoJSONSource | undefined)?.setData(
      pts.length >= 2
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: pts.map(coord) } }
        : emptyCollection()
    )
  }, [planningWaypoints, mapLoaded])

  // Search box outline and its eight resize handles.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    const area = planning ? searchArea : null
    const box = map.getSource('search-area') as GeoJSONSource | undefined
    const handles = map.getSource('search-area-handles') as GeoJSONSource | undefined
    if (!area) {
      box?.setData(emptyCollection())
      handles?.setData(emptyCollection())
      return
    }
    const ring = [...areaCorners(area), areaCorners(area)[0]].map(coord)
    box?.setData({ type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [ring] } })
    const pts: Feature[] = []
    for (const sx of [-1, 0, 1]) {
      for (const sy of [-1, 0, 1]) {
        if (sx === 0 && sy === 0) continue
        pts.push(point(fromLocal(area.center, (sx * area.widthM) / 2, (sy * area.lengthM) / 2), { sx, sy }))
      }
    }
    handles?.setData(collection(pts))
  }, [searchArea, planning, mapLoaded])

  // Follow the selected detection.
  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded) return
    ;(map.getSource('targets') as GeoJSONSource | undefined)?.setData(targetData(detections, selectedId))
    const selected = detections.find((d) => d.id === selectedId)
    if (selected) targetLabelRef.current?.setLngLat(coord(selected.estimatedPosition))
  }, [detections, selectedId, mapLoaded])

  // Planning mode: click to add a waypoint; drag a waypoint to move it, or drag the route to move it all.
  // Latest props live in refs so the map listeners are bound once per planning session.
  const planningRef = useRef({ points: planningWaypoints ?? [], onMapClick, onPlanningWaypointsChange, searchArea, onSearchAreaChange })
  planningRef.current = { points: planningWaypoints ?? [], onMapClick, onPlanningWaypointsChange, searchArea, onSearchAreaChange }

  useEffect(() => {
    const map = mapRef.current
    if (!map || !mapLoaded || !planning) return
    const canvas = map.getCanvas()
    const toLatLon = (e: MapMouseEvent): LatLon => ({ lat: e.lngLat.lat, lon: e.lngLat.lng })
    type Hit =
      | { kind: 'handle'; sx: number; sy: number }
      | { kind: 'area' }
      | { kind: 'point'; idx: number }
      | { kind: 'route' }
    const hit = (e: MapMouseEvent): Hit | null => {
      if (planningRef.current.searchArea) {
        // Generated pattern: the box is the control; waypoints follow it.
        const h = map.queryRenderedFeatures(e.point, { layers: ['search-area-handles'] })[0]
        if (h) return { kind: 'handle', sx: Number(h.properties?.sx), sy: Number(h.properties?.sy) }
        const inside = map.queryRenderedFeatures(e.point, { layers: ['search-area-fill', 'planning-route-hit'] })[0]
        return inside ? { kind: 'area' } : null
      }
      const wp = map.queryRenderedFeatures(e.point, { layers: ['planning-waypoints-circle'] })[0]
      if (wp) return { kind: 'point' as const, idx: Number(wp.properties?.idx) }
      const route = map.queryRenderedFeatures(e.point, { layers: ['planning-route-hit'] })[0]
      return route ? { kind: 'route' as const } : null
    }

    let suppressClick = false
    let dragging = false

    const cursorFor = (h: Hit | null) => {
      if (!h) return ''
      if (h.kind !== 'handle') return 'grab'
      if (h.sx === 0) return 'ns-resize'
      if (h.sy === 0) return 'ew-resize'
      return h.sx === h.sy ? 'nesw-resize' : 'nwse-resize'
    }

    const onClick = (e: MapMouseEvent) => {
      if (suppressClick) { suppressClick = false; return }
      if (planningRef.current.searchArea) return // the pattern is generated; clicks don't add waypoints
      if (hit(e)?.kind === 'point') return // clicking a waypoint never adds another on top of it
      planningRef.current.onMapClick?.(toLatLon(e))
    }

    const onHover = (e: MapMouseEvent) => {
      if (!dragging) canvas.style.cursor = cursorFor(hit(e))
    }

    const onDown = (e: MapMouseEvent) => {
      const target = hit(e)
      const { onPlanningWaypointsChange: onChange, onSearchAreaChange: onArea, searchArea: area0 } = planningRef.current
      if (!target) return
      if ((target.kind === 'handle' || target.kind === 'area') ? !onArea || !area0 : !onChange) return
      e.preventDefault() // stop the map panning while we drag
      const start = toLatLon(e)
      const original = planningRef.current.points
      let moved = false
      dragging = true
      canvas.style.cursor = target.kind === 'handle' ? cursorFor(target) : 'grabbing'

      const onMove = (ev: MapMouseEvent) => {
        moved = true
        const here = toLatLon(ev)
        if (target.kind === 'handle') onArea!(resizeArea(area0!, target, here))
        else if (target.kind === 'area') onArea!({ ...area0!, center: translate([area0!.center], start, here)[0] })
        else if (target.kind === 'point') onChange!(original.map((p, i) => (i === target.idx ? here : p)))
        else onChange!(translate(original, start, here))
      }
      const onUp = () => {
        map.off('mousemove', onMove)
        dragging = false
        canvas.style.cursor = ''
        if (moved) {
          // Swallow the click that may follow this mouseup; reset if none comes.
          suppressClick = true
          setTimeout(() => { suppressClick = false }, 0)
        }
      }
      map.on('mousemove', onMove)
      map.once('mouseup', onUp)
    }

    map.on('click', onClick)
    map.on('mousemove', onHover)
    map.on('mousedown', onDown)
    return () => {
      map.off('click', onClick)
      map.off('mousemove', onHover)
      map.off('mousedown', onDown)
      canvas.style.cursor = ''
    }
  }, [planning, mapLoaded])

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
