import { useRef } from 'react'
import { formatPercent } from '../format'
import type { Detection, Mission } from '../types'
import { FullscreenIcon } from './Icons'
import { ImageSlot } from './ImageSlot'
import './CameraPanel.css'

interface Props {
  camera: Mission['camera']
  rgb: Mission['payload']['rgb']
  headingDeg: number
  detection?: Detection
}

function FeedPlaceholder() {
  return (
    <div className="feed-placeholder">
      <span></span>
    </div>
  )
}

export function CameraPanel({ camera, rgb, headingDeg, detection }: Props) {
  const panelRef = useRef<HTMLElement>(null)
  const live = rgb.state === 'streaming'

  return (
    <section ref={panelRef} className="panel camera-panel" aria-label="Camera feed">
      <div className="camera-stage">
        <div className="camera-frame">
          <ImageSlot src={camera.src} alt="Video feed frame" placeholder={<FeedPlaceholder />} className="camera-image" />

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
              Video Feed · {rgb.resolution} · {rgb.fps} fps
            </span>
          </div>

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
