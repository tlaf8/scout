import './Instruments.css'

const SWEEP_DEG = 270 // dial runs from -135° to +135° (0° = straight up)

/** Dial angle for a value, clamped to the gauge range. */
export function gaugeAngle(value: number, min: number, max: number): number {
  const f = Math.max(0, Math.min(1, (value - min) / (max - min)))
  return -SWEEP_DEG / 2 + f * SWEEP_DEG
}

function polar(r: number, angleDeg: number) {
  const a = ((angleDeg - 90) * Math.PI) / 180
  return { x: r * Math.cos(a), y: r * Math.sin(a) }
}

function arc(r: number, fromDeg: number, toDeg: number) {
  const s = polar(r, fromDeg)
  const e = polar(r, toDeg)
  const large = toDeg - fromDeg > 180 ? 1 : 0
  return `M${s.x.toFixed(2)} ${s.y.toFixed(2)} A${r} ${r} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`
}

interface DialProps {
  label: string
  value: number
  unit: string
  min: number
  max: number
  tone: 'ok' | 'accent'
}

function Dial({ label, value, unit, min, max, tone }: DialProps) {
  const start = -SWEEP_DEG / 2
  const end = gaugeAngle(value, min, max)
  const ticks = Array.from({ length: 10 }, (_, i) => start + (i * SWEEP_DEG) / 9)

  return (
    <figure className="instrument" aria-label={`${label} ${value} ${unit}`}>
      <svg viewBox="-60 -60 120 120">
        <circle r="56" className="dial-face" />
        {ticks.map((t) => {
          const a = polar(50, t)
          const b = polar(44, t)
          return <line key={t} x1={a.x} y1={a.y} x2={b.x} y2={b.y} className="dial-tick" />
        })}
        <path d={arc(52, start, start + SWEEP_DEG)} className="dial-track" />
        <path d={arc(52, start, end)} className={`dial-value dial-${tone}`} />
        <text y="6" className="dial-number num">
          {value}
        </text>
        <text y="22" className="dial-unit">
          {unit}
        </text>
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

function HeadingIndicator({ headingDeg }: { headingDeg: number }) {
  return (
    <figure className="instrument" aria-label={`Heading ${headingDeg}°`}>
      <svg viewBox="-60 -60 120 120">
        <defs>
          <clipPath id="attitude-clip">
            <circle r="52" />
          </clipPath>
          <linearGradient id="attitude-sky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#1e5fbf" />
            <stop offset="1" stopColor="#4f8fe0" />
          </linearGradient>
          <linearGradient id="attitude-ground" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7a5a32" />
            <stop offset="1" stopColor="#4a3620" />
          </linearGradient>
        </defs>
        <circle r="56" className="dial-face" />
        <g clipPath="url(#attitude-clip)">
          <rect x="-60" y="-60" width="120" height="60" fill="url(#attitude-sky)" />
          <rect x="-60" y="0" width="120" height="60" fill="url(#attitude-ground)" />
          <line x1="-52" y1="0" x2="52" y2="0" className="attitude-horizon" />
          {[-20, -10, 10, 20].map((p) => (
            <line key={p} x1={-8} y1={p} x2={8} y2={p} className="attitude-pitch" />
          ))}
        </g>
        <path d="M-22 0h14l4 5 4-5h14" className="attitude-aircraft" />
        <text y="-40" className="attitude-north">
          N
        </text>
        <text y="38" className="dial-number num heading-number">
          {headingDeg}°
        </text>
      </svg>
      <figcaption>Heading</figcaption>
    </figure>
  )
}

interface Props {
  altitudeAglM: number
  groundSpeedMps: number
  headingDeg: number
}

export function Instruments({ altitudeAglM, groundSpeedMps, headingDeg }: Props) {
  return (
    <section className="panel instruments" aria-label="Flight instruments">
      <Dial label="Altitude (AGL)" value={altitudeAglM} unit="m" min={0} max={200} tone="ok" />
      <Dial label="Ground Speed" value={groundSpeedMps} unit="m/s" min={0} max={25} tone="accent" />
      <HeadingIndicator headingDeg={headingDeg} />
    </section>
  )
}
