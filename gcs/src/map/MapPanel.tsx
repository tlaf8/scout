import { useRef, useState } from 'react'
import { LayersIcon, MinusIcon, NorthIcon, PlaneIcon, PlusIcon } from '../components/Icons'
import type { LatLon } from '../types'
import { HOME_SVG } from './homeIcon'
import { OfflineMap, type MapHandle, type OfflineMapProps } from './OfflineMap'
import './MapPanel.css'

export interface MapPanelProps extends Omit<OfflineMapProps, 'ref' | 'homeDraggable' | 'onHomeClick' | 'onHomeDrop'> {
  planningActive?: boolean
  /** Request a new takeoff/landing point; the marker follows telemetry once the bridge accepts it. */
  onSetHome?: (ll: LatLon) => void
}

type HomeEdit = 'idle' | 'confirm' | 'moving'

export function MapPanel(props: MapPanelProps) {
  const { planningActive, onSetHome, ...offlineProps } = props
  const mapRef = useRef<MapHandle>(null)
  const [legendOpen, setLegendOpen] = useState(true)
  const [homeEdit, setHomeEdit] = useState<HomeEdit>('idle')
  const canMoveHome = !!onSetHome

  return (
    <section className={`panel map-panel${planningActive ? ' map-panel-planning' : ''}`} aria-label="Mission map">
      <OfflineMap
        ref={mapRef}
        {...offlineProps}
        homeDraggable={homeEdit === 'moving'}
        onHomeClick={() => canMoveHome && homeEdit === 'idle' && setHomeEdit('confirm')}
        onHomeDrop={(ll) => { setHomeEdit('idle'); onSetHome?.(ll) }}
      />

      {homeEdit === 'confirm' && (
        <div className="map-dialog" role="alertdialog" aria-label="Move takeoff and landing point">
          <p className="map-dialog-title">Move the takeoff / landing point?</p>
          <p className="map-dialog-text">The aircraft takes off here and returns here on RTL.</p>
          <div className="map-dialog-actions">
            <button type="button" className="map-dialog-btn" onClick={() => setHomeEdit('idle')}>Cancel</button>
            <button type="button" className="map-dialog-btn map-dialog-btn-primary" onClick={() => setHomeEdit('moving')}>Move</button>
          </div>
        </div>
      )}

      {homeEdit === 'moving' && (
        <div className="map-planning-banner map-home-banner">
          Drag the H marker to the new takeoff / landing point
          <button type="button" onClick={() => setHomeEdit('idle')}>Cancel</button>
        </div>
      )}

      <div className="map-modes" role="group" aria-label="Map mode">
        <button type="button" aria-pressed="true">
          Map
        </button>
        <button type="button" disabled title="Satellite imagery is not available offline">
          Satellite
        </button>
      </div>

      {planningActive && (
        <div className="map-planning-banner">
          {offlineProps.searchArea
            ? `Search area ${Math.round(offlineProps.searchArea.widthM)} × ${Math.round(offlineProps.searchArea.lengthM)} m — drag inside to move, drag edges or corners to resize`
            : 'Planning — click to add waypoints, drag to move them'}
        </div>
      )}

      {legendOpen && (
        <ul className="map-legend" aria-label="Map legend">
          <li>
            <PlaneIcon className="icon tone-accent" /> UAV
          </li>
          <li>
            <span className="legend-home" dangerouslySetInnerHTML={{ __html: HOME_SVG }} /> Takeoff / Landing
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
