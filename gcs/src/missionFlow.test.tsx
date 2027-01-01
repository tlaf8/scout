import { act, fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'
import { PRESETS } from './presets'

const FIG8_COUNT = PRESETS[0].build({ center: { lat: 51.113, lon: -114.11 }, ...PRESETS[0].size }).length

// Map needs WebGL; expose a button that drops a waypoint instead.
type LL = { lat: number; lon: number }
vi.mock('./map/OfflineMap', () => ({
  OfflineMap: ({ onMapClick, onCenterChange, searchArea, onSearchAreaChange }: {
    onMapClick?: (ll: LL) => void
    onCenterChange?: (ll: LL) => void
    searchArea?: { center: LL; widthM: number; lengthM: number } | null
    onSearchAreaChange?: (a: { center: LL; widthM: number; lengthM: number }) => void
  }) => (
    <>
      {searchArea && (
        <button onClick={() => onSearchAreaChange?.({ ...searchArea, widthM: 800, lengthM: 1200 })}>grow-area</button>
      )}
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
    expect(panel().getByText(/Search complete. The aircraft is returning to land at the takeoff\/landing point/)).toBeTruthy()
    expect(screen.getByText('Search complete: returning to land')).toBeTruthy()

    act(() => ws.push({ type: 'landed' }))
    expect(panel().getByText(/has landed at the takeoff\/landing point/)).toBeTruthy()
    expect(screen.getByText('Landed at takeoff/landing point')).toBeTruthy()
  })

  it('stops the search and returns to land when the battery reserve is reached', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: true, errorCode: 0 }))
    act(() => ws.push(telem({ active: true, waypoint: 1, waypoints: 2 })))
    expect(screen.getByText('Searching: waypoint 1 of 2')).toBeTruthy()

    act(() => ws.push({ type: 'battery_rtl', batteryPct: 25, thresholdPct: 25 }))
    expect(panel().getByText(/Battery reached the 25 % reserve/)).toBeTruthy()
    expect(screen.getByText('Low battery: returning to land')).toBeTruthy()
  })

  it('header has no Mission field, only a descriptive state', () => {
    setup()
    expect(screen.queryByText('Mission', { selector: '.header-label' })).toBeNull()
    expect(screen.getByText('Standby: no mission loaded')).toBeTruthy()
    fireEvent.click(panel().getByRole('button', { name: 'Plan Mission' }))
    expect(screen.getByText('Planning: set the search area')).toBeTruthy()
  })

  it('explains a low-battery upload rejection', () => {
    const ws = setup()
    planTwoWaypoints()
    upload()
    act(() => ws.push({ type: 'mission_ack', success: false, errorCode: -1, reason: 'battery_low' }))
    expect(panel().getByText(/25 % reserve/)).toBeTruthy()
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
    fireEvent.click(panel().getByRole('button', { name: 'Stop and land' }))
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
    fireEvent.click(panel().getByRole('button', { name: /figure-eights/i }))
    expect(panel().getAllByRole('button', { name: /Remove waypoint/ })).toHaveLength(FIG8_COUNT)
    fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
    upload()
    const sent = ws.sent.at(-1) as { type: string; waypoints: unknown[] }
    expect(sent.type).toBe('upload_mission')
    expect(sent.waypoints).toHaveLength(FIG8_COUNT)
  })

  it('builds presets around the centre of the visible map, not the aircraft', () => {
    const ws = setup()
    fireEvent.click(screen.getByRole('button', { name: 'pan-map' }))
    fireEvent.click(panel().getByRole('button', { name: /figure-eights/i }))
    fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
    upload()
    const pts = (ws.sent.at(-1) as { waypoints: LL[] }).waypoints
    const mid = (v: number[]) => (Math.min(...v) + Math.max(...v)) / 2
    // End loops are not perfectly symmetric, so allow ~15 m.
    expect(Math.abs(mid(pts.map((p) => p.lon)) - -114.07)).toBeLessThan(0.0002)
    expect(Math.abs(mid(pts.map((p) => p.lat)) - 51.05)).toBeLessThan(0.0002)
  })

  it('resizing the search box regenerates the pattern', () => {
    setup()
    fireEvent.click(panel().getByRole('button', { name: /figure-eights/i }))
    fireEvent.click(screen.getByRole('button', { name: 'grow-area' }))
    expect(screen.getByText(/Search area 800 × 1200 m/)).toBeTruthy()
    expect(panel().getAllByRole('button', { name: /Remove waypoint/ }).length).toBeGreaterThan(FIG8_COUNT)
  })

  it('keeps the search box when a saved pattern is edited, drops it once hand-edited', () => {
    setup()
    fireEvent.click(panel().getByRole('button', { name: /figure-eights/i }))
    fireEvent.click(panel().getByRole('button', { name: 'Save Mission' }))
    fireEvent.click(panel().getByRole('button', { name: 'Edit' }))
    expect(screen.getByRole('button', { name: 'grow-area' })).toBeTruthy()
    fireEvent.click(panel().getAllByRole('button', { name: /Remove waypoint/ })[0])
    expect(screen.queryByRole('button', { name: 'grow-area' })).toBeNull()
  })

  it('replaces the route when a preset is picked while planning', () => {
    setup()
    planTwoWaypoints()
    fireEvent.click(panel().getByRole('button', { name: 'Edit' }))
    fireEvent.change(panel().getByRole('combobox', { name: 'Load preset' }), { target: { value: 'figure8' } })
    expect(panel().getAllByRole('button', { name: /Remove waypoint/ })).toHaveLength(FIG8_COUNT)
  })
})
