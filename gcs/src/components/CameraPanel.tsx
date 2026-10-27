import { useRef, useState } from 'react'
import { formatPercent } from '../format'
import type { Detection, Mission } from '../types'
import { EyeOffIcon, FullscreenIcon, ThermometerIcon } from './Icons'
import { ImageSlot } from './ImageSlot'
import './CameraPanel.css'

interface Props {
  camera: Mission['camera']
  rgb: Mission['payload']['rgb']
  thermalAvailable: boolean
  headingDeg: number
  detection?: Detection
}

function FeedPlaceholder() {
  return (
    <div className="feed-placeholder">
      <span>RGB camera feed</span>
      <small>Add gcs/public/local/camera.jpg to preview with a real frame</small>
    </div>
  )
}

export function CameraPanel({ camera, rgb, thermalAvailable, headingDeg, detection }: Props) {
  const panelRef = useRef<HTMLElement>(null)
  const [thermalOn, setThermalOn] = useState(false)
  const live = rgb.state === 'streaming'

  return (
    <section ref={panelRef} className="panel camera-panel" aria-label="Camera feed">
      <div className="camera-stage">
        <div className="camera-frame">
          <ImageSlot src={camera.src} alt="RGB camera frame" placeholder={<FeedPlaceholder />} className="camera-image" />

          <div className="reticle" aria-hidden="true" />

          {detection && (
            <div
              className="camera-bbox"
              style={{
                left: `${detection.bbox.x * 100}%`,
                top: `${detection.bbox.y * 100}%`,
                width: `${detection.bbox.w * 100}%`,
                height: `${detection.bbox.h * 100}%`,
              }}
            >
              <span className="camera-bbox-label num">
                {detection.label} {formatPercent(detection.confidence)}
              </span>
            </div>
          )}

          <div className="camera-top-left overlay-pill">
            <span className={`camera-live${live ? '' : ' is-off'}`}>
              <span className="dot" />
              {live ? 'LIVE' : rgb.state.toUpperCase()}
            </span>
            <span className="camera-sep" />
            <span className="num">
              RGB Camera · {rgb.resolution} · {rgb.fps} fps
            </span>
          </div>

          {thermalAvailable && (
            <button
              type="button"
              className="camera-top-right overlay-pill camera-thermal"
              aria-pressed={thermalOn}
              onClick={() => setThermalOn((v) => !v)}
            >
              <ThermometerIcon />
              Thermal
              <span className="camera-sep" />
              {thermalOn ? <span className="dot tone-ok" /> : <EyeOffIcon />}
            </button>
          )}

          <div className="camera-compass" aria-label={`Heading ${headingDeg}°`}>
            <span className="compass-n">N</span>
            <span className="compass-e">E</span>
            <span className="compass-s">S</span>
            <span className="compass-w">W</span>
            <svg viewBox="-10 -10 20 20" className="compass-arrow" style={{ transform: `rotate(${headingDeg}deg)` }}>
              <path d="M0 -8 5 6 0 3 -5 6Z" />
            </svg>
          </div>

          <button
            type="button"
            className="camera-fullscreen overlay-pill"
            aria-label="Fullscreen"
            onClick={() => panelRef.current?.requestFullscreen?.()}
          >
            <FullscreenIcon />
          </button>
        </div>
      </div>
    </section>
  )
}
