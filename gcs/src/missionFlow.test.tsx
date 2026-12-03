import { act, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'

// Map needs WebGL; expose a button that drops a waypoint instead.
type LL = { lat: number; lon: number }
vi.mock('./map/OfflineMap', () => ({
  OfflineMap: ({ onMapClick, onCenterChange }: { onMapClick?: (ll: LL) => void; onCenterChange?: (ll: LL) => void }) => (
    <>
      <button onClick={() => onMapClick?.({ lat: 51.115 + Math.random() / 1000, lon: -114.11 })}>add-wp</button>
      <button onClick={() => onCenterChange?.({ lat: 51.05, lon: -114.07 })}>pan-map</button>
    </>
  ),
}))

class FakeWS {
  static OPEN = 1
  static instances: FakeWS[] = []
  readyState = 0
  sent: Record<string, unknown>[] = []
  onopen?: () => void
  onmessage?: (e: { data: string }) => void
  onclose?: () => void
  onerror?: () => void
  constructor() { FakeWS.instances.push(this) }
  send(data: string) { this.sent.push(JSON.parse(data)) }
  close() { this.readyState = 3 }
  open() { this.readyState = 1; this.onopen?.() }
  push(msg: object) { this.onmessage?.({ data: JSON.stringify(msg) }) }
  drop() { this.readyState = 3; this.onclose?.() }
}

const telem = (mission: object | null = null) => ({
  uav: {
    connected: true, batteryPct: 90, batteryMinutes: 30,
    gps: { fix: 'ok', hdop: 1, accuracyM: 1.5 },
    position: { lat: 51.113, lon: -114.11 }, altitudeAglM: 0, groundSpeedMps: 0, headingDeg: 0,
    link: { quality: 'good', latencyMs: 0 }, mode: 'Manual',
  },
  track: [],
  mission,
})

const panel = () => within(screen.getByRole('region', { name: 'Mission planning' }))

function setup() {
  FakeWS.instances = []
  vi.stubGlobal('WebSocket', FakeWS)
  render(<App />)
  const ws = FakeWS.instances.at(-1)!
  act(() => { ws.open(); ws.push(telem()) })
  return ws
}

function planTwoWaypoints() {
  fireEvent.click(panel().getByRole('button', { name: 'Plan Mission' }))
  fireEvent.click(screen.getByRole('button', { name: 'add-wp' }))
  fireEvent.click(screen.getByRole('button', { name: 'add-wp' }))
  fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
}

const upload = () => fireEvent.click(panel().getByRole('button', { name: /Upload & Fly/ }))

describe('mission flow against the bridge', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

  it('uploads, shows progress, and completes', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    expect(ws.sent.at(-1)).toMatchObject({ type: 'upload_mission' })
    expect(panel().getByText('Uploading mission to ArduPilot…')).toBeTruthy()

    act(() => ws.push({ type: 'mission_ack', success: true, errorCode: 0 }))
    act(() => ws.push(telem({ active: true, waypoint: 2, waypoints: 2 })))
    expect(panel().getByText('Waypoint 2 of 2')).toBeTruthy()

    act(() => ws.push({ type: 'mission_complete' }))
    expect(panel().getByText(/Mission complete/)).toBeTruthy()
  })

  it('shows the bridge reason when the upload is rejected', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: false, errorCode: -1, reason: 'no_gps' }))
    expect(panel().getByText('Waiting for a GPS fix. Try again shortly.')).toBeTruthy()
    expect(panel().getByRole('button', { name: /Upload & Fly/ })).toBeTruthy()
  })

  it('does not reuse a previous ack for a new upload', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: true, errorCode: 0 }))
    fireEvent.click(panel().getByRole('button', { name: 'RTL' }))
    expect(ws.sent.at(-1)).toMatchObject({ type: 'stop_mission' })

    upload()  // second upload: must wait for a fresh ack
    expect(panel().getByText('Uploading mission to ArduPilot…')).toBeTruthy()
  })

  it('does not complete on an old completion when a new mission starts', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: true, errorCode: 0 }))
    act(() => ws.push({ type: 'mission_complete' }))
    fireEvent.click(panel().getByRole('button', { name: 'Reset' }))
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: true, errorCode: 0 }))
    expect(panel().getByText(/Mission active/)).toBeTruthy()
  })

  it('leaves Uploading when the bridge connection drops', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.drop())
    expect(panel().getByText('The GCS is not connected to the bridge.')).toBeTruthy()
  })

  it('times out if the bridge never answers', () => {
    vi.useFakeTimers()
    setup()
    planTwoWaypoints()
    upload()
    act(() => { vi.advanceTimersByTime(30_001) })
    expect(panel().getByText('No response from the bridge.')).toBeTruthy()
  })

  it('refuses to upload when the bridge is offline', () => {
    const ws = setup()
    planTwoWaypoints()
    act(() => ws.drop())
    upload()
    expect(panel().getByText('The GCS is not connected to the bridge.')).toBeTruthy()
    expect(ws.sent.some((m) => m.type === 'upload_mission')).toBe(false)
  })

  it('resumes a running mission after a page reload', () => {
    const ws = setup()
    act(() => ws.push(telem({ active: true, waypoint: 1, waypoints: 3 })))
    expect(panel().getByText('Waypoint 1 of 3')).toBeTruthy()
  })

  it('ignores malformed bridge messages', () => {
    const ws = setup()
    act(() => { ws.onmessage?.({ data: 'not json' }); ws.push({ foo: 1 }); ws.push({ uav: null }) })
    expect(panel().getByRole('button', { name: 'Plan Mission' })).toBeTruthy()
  })

  it('loads a preset into planning and uploads its waypoints', () => {
    const ws = setup()
    fireEvent.click(panel().getByRole('button', { name: /Parallel track/ }))
    expect(panel().getAllByRole('button', { name: /Remove waypoint/ })).toHaveLength(22)
    fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
    upload()
    const sent = ws.sent.at(-1) as { type: string; waypoints: unknown[] }
    expect(sent.type).toBe('upload_mission')
    expect(sent.waypoints).toHaveLength(22)
  })

  it('builds presets around the centre of the visible map, not the aircraft', () => {
    const ws = setup()
    fireEvent.click(screen.getByRole('button', { name: 'pan-map' }))
    fireEvent.click(panel().getByRole('button', { name: /Perimeter/ }))
    fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
    upload()
    const pts = (ws.sent.at(-1) as { waypoints: LL[] }).waypoints.slice(0, 4)
    const lat = pts.reduce((s, p) => s + p.lat, 0) / 4
    const lon = pts.reduce((s, p) => s + p.lon, 0) / 4
    expect(lat).toBeCloseTo(51.05, 4)
    expect(lon).toBeCloseTo(-114.07, 4)
  })

  it('replaces the route when a preset is picked while planning', () => {
    setup()
    planTwoWaypoints()
    fireEvent.click(panel().getByRole('button', { name: 'Edit' }))
    fireEvent.change(panel().getByRole('combobox', { name: 'Load preset' }), { target: { value: 'perimeter' } })
    expect(panel().getAllByRole('button', { name: /Remove waypoint/ })).toHaveLength(5)
  })
})
