import { useRef, useState } from 'react'
import { LayersIcon, MinusIcon, NorthIcon, PlaneIcon, PlusIcon } from '../components/Icons'
import { OfflineMap, type MapHandle, type OfflineMapProps } from './OfflineMap'
import './MapPanel.css'

export interface MapPanelProps extends Omit<OfflineMapProps, 'ref'> {
  planningActive?: boolean
}

export function MapPanel(props: MapPanelProps) {
  const { planningActive, ...offlineProps } = props
  const mapRef = useRef<MapHandle>(null)
  const [legendOpen, setLegendOpen] = useState(true)

  return (
    <section className={`panel map-panel${planningActive ? ' map-panel-planning' : ''}`} aria-label="Mission map">
      <OfflineMap ref={mapRef} {...offlineProps} />

      <div className="map-modes" role="group" aria-label="Map mode">
        <button type="button" aria-pressed="true">
          Map
        </button>
        <button type="button" disabled title="Satellite imagery is not available offline">
          Satellite
        </button>
      </div>

      {planningActive && (
        <div className="map-planning-banner">Planning — click to add waypoints, drag to move them</div>
      )}

      {legendOpen && (
        <ul className="map-legend" aria-label="Map legend">
          <li>
            <PlaneIcon className="icon tone-accent" /> UAV (You)
          </li>
          <li>
            <span className="legend-track" /> Flight Track
          </li>
          <li>
            <span className="legend-ring legend-target" /> Detected Target
          </li>
          <li>
            <span className="legend-ring legend-waypoint" /> Waypoint
          </li>
        </ul>
      )}

      <div className="map-controls">
        <button type="button" className="map-control map-control-round" aria-label="Reset north" onClick={() => mapRef.current?.resetNorth()}>
          <span className="map-north-label">N</span>
          <NorthIcon />
        </button>
        <button
          type="button"
          className="map-control map-control-round"
          aria-label="Toggle legend"
          aria-pressed={legendOpen}
          onClick={() => setLegendOpen((v) => !v)}
        >
          <LayersIcon />
        </button>
        <div className="map-zoom">
          <button type="button" className="map-control" aria-label="Zoom in" onClick={() => mapRef.current?.zoomIn()}>
            <PlusIcon />
          </button>
          <button type="button" className="map-control" aria-label="Zoom out" onClick={() => mapRef.current?.zoomOut()}>
            <MinusIcon />
          </button>
        </div>
      </div>
    </section>
  )
}
