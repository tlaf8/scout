// Inline SVG icons (24x24, stroke-based) so the app needs no icon package or network access.
import type { ReactNode, SVGProps } from 'react'

type IconProps = SVGProps<SVGSVGElement> & { title?: string }

function Icon({ children, title, ...props }: IconProps & { children: ReactNode }) {
  return (
    <svg
      className="icon"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={title ? undefined : true}
      role={title ? 'img' : undefined}
      {...props}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  )
}

export const LogoMark = (p: IconProps) => (
  <Icon {...p} viewBox="0 0 40 32" strokeWidth={2.4}>
    <path d="M2 30 20 3l18 27" />
    <path d="M9 30 20 13l11 17" />
    <path d="M16 30l4-6 4 6" />
  </Icon>
)

export const ClockIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3 2" />
  </Icon>
)

export const LinkIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
    <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
  </Icon>
)

export const BatteryIcon = ({ level = 1, ...p }: IconProps & { level?: number }) => (
  <Icon {...p}>
    <rect x="6" y="4" width="12" height="18" rx="2" />
    <path d="M10 2h4" />
    <rect
      x="8.5"
      y={6.5 + 13 * (1 - Math.max(0, Math.min(1, level)))}
      width="7"
      height={13 * Math.max(0, Math.min(1, level))}
      fill="currentColor"
      stroke="none"
    />
  </Icon>
)

export const PinIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
    <circle cx="12" cy="10" r="2.4" />
  </Icon>
)

export const GpsIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 17s-5-4.3-5-8.5a5 5 0 0 1 10 0C17 12.7 12 17 12 17Z" />
    <circle cx="12" cy="8.5" r="1.8" />
    <path d="M8 20h8" />
  </Icon>
)

export const PlaneIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 2v20M12 9 3 13v2l9-2 9 2v-2l-9-4ZM9 21l3-1 3 1" />
  </Icon>
)

export const GearIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.6 1.6 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.6 1.6 0 0 0-1.8-.3 1.6 1.6 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.6 1.6 0 0 0-1-1.5 1.6 1.6 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.6 1.6 0 0 0 .3-1.8 1.6 1.6 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.6 1.6 0 0 0 1.5-1 1.6 1.6 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.6 1.6 0 0 0 1.8.3H9a1.6 1.6 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.6 1.6 0 0 0 1 1.5 1.6 1.6 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.6 1.6 0 0 0-.3 1.8V9a1.6 1.6 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.6 1.6 0 0 0-1.5 1Z" />
  </Icon>
)

export const ChevronDownIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m6 9 6 6 6-6" />
  </Icon>
)

export const ChevronLeftIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m15 6-6 6 6 6" />
  </Icon>
)

export const ChevronRightIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m9 6 6 6-6 6" />
  </Icon>
)

export const SignalIcon = ({ bars = 4, ...p }: IconProps & { bars?: number }) => (
  <Icon {...p} strokeWidth={2.6}>
    {[0, 1, 2, 3].map((i) => (
      <path key={i} d={`M${5 + i * 5} 20v-${4 + i * 4}`} opacity={i < bars ? 1 : 0.25} />
    ))}
  </Icon>
)

export const AltitudeIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 4 4 19h16L12 4Z" fill="currentColor" stroke="none" />
  </Icon>
)

export const SpeedIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4.5 17a8.5 8.5 0 1 1 15 0" />
    <path d="m12 13 4-4" />
  </Icon>
)

export const CameraIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 8h3l2-3h6l2 3h3v11H4V8Z" />
    <circle cx="12" cy="13" r="3.5" />
  </Icon>
)

export const ThermometerIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M10 14V5a2 2 0 1 1 4 0v9a4 4 0 1 1-4 0Z" />
    <path d="M12 9v7" />
  </Icon>
)

export const EyeOffIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M3 3l18 18" />
    <path d="M10.6 6.1A9.8 9.8 0 0 1 12 6c5 0 9 6 9 6a16 16 0 0 1-2.6 3.2M6.3 7.6A16 16 0 0 0 3 12s4 6 9 6a9 9 0 0 0 3.6-.8" />
    <path d="M9.9 10a3 3 0 0 0 4.1 4.1" />
  </Icon>
)

export const ScanIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" />
    <circle cx="12" cy="12" r="3.5" />
  </Icon>
)

export const TargetIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" />
    <circle cx="12" cy="12" r="4.5" />
    <circle cx="12" cy="12" r="1" fill="currentColor" />
  </Icon>
)

export const PersonIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="7" r="3.5" fill="currentColor" stroke="none" />
    <path d="M5 21a7 7 0 0 1 14 0H5Z" fill="currentColor" stroke="none" />
  </Icon>
)

export const UncertaintyIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="12" r="8.5" strokeDasharray="3 3" />
    <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
  </Icon>
)

export const CheckIcon = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.4}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Icon>
)

export const CloseIcon = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Icon>
)

export const FullscreenIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5" />
  </Icon>
)

export const LayersIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="m12 3 9 5-9 5-9-5 9-5Z" fill="currentColor" stroke="none" />
    <path d="m3 13 9 5 9-5" />
  </Icon>
)

export const PlusIcon = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M12 5v14M5 12h14" />
  </Icon>
)

export const MinusIcon = (p: IconProps) => (
  <Icon {...p} strokeWidth={2.2}>
    <path d="M5 12h14" />
  </Icon>
)

export const NorthIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M12 3 7 20l5-4 5 4-5-17Z" fill="currentColor" stroke="none" />
  </Icon>
)

export const PlayIcon = (p: IconProps) => (
  <Icon {...p}>
    <path d="M6 4l13 8-13 8V4Z" fill="currentColor" stroke="none" />
  </Icon>
)

export const StopIcon = (p: IconProps) => (
  <Icon {...p}>
    <rect x="5" y="5" width="14" height="14" rx="2" fill="currentColor" stroke="none" />
  </Icon>
)

export const RouteIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="5" cy="6" r="2" />
    <circle cx="19" cy="18" r="2" />
    <path d="M5 8v3a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v1" />
  </Icon>
)

export const EventsIcon = (p: IconProps) => (
  <Icon {...p}>
    <circle cx="12" cy="8" r="3.5" />
    <path d="M5 21a7 7 0 0 1 14 0" />
  </Icon>
)
