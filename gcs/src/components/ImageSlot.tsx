import { useState, type ReactNode } from 'react'
import './ImageSlot.css'

interface Props {
  src: string
  alt: string
  /** Shown until the image loads, and permanently if the file is missing. */
  placeholder: ReactNode
  className?: string
}

/** Image from gcs/public/local/ (gitignored, operator-provided) with a drawn fallback. */
export function ImageSlot({ src, alt, placeholder, className = '' }: Props) {
  const [loaded, setLoaded] = useState(false)
  const [missing, setMissing] = useState(false)

  return (
    <div className={`image-slot ${className}`}>
      {!loaded && <div className="image-slot-placeholder">{placeholder}</div>}
      {!missing && (
        <img
          src={src}
          alt={alt}
          className={loaded ? 'is-loaded' : ''}
          onLoad={() => setLoaded(true)}
          onError={() => setMissing(true)}
        />
      )}
    </div>
  )
}
