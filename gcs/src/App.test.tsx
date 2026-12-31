import type { ComponentType } from 'react'
import { fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'

// MapLibre needs WebGL, which jsdom lacks; the map itself is covered by offlineStyle tests.
vi.mock('./map/OfflineMap', () => ({ OfflineMap: () => <div data-testid="offline-map" /> }))

const detectionPanel = () => within(screen.getByRole('region', { name: 'Detection' }))

describe('App (live)', () => {
  it('renders every area of the mission screen while disconnected', () => {
    render(<App />)
    for (const name of ['Camera feed', 'Mission map', 'Detection', 'Mission events', 'Flight instruments']) {
      expect(screen.getByRole('region', { name })).toBeTruthy()
    }
    expect(screen.getByRole('complementary', { name: 'UAV status' })).toBeTruthy()
    expect(screen.getByText('Standby: no mission loaded')).toBeTruthy()
    expect(screen.getByText('Disconnected')).toBeTruthy()
  })

  it('shows no sample detections or events', () => {
    render(<App />)
    expect(detectionPanel().queryByText('1 of 3')).toBeNull()
    expect(screen.queryByText('Possible Person 87%')).toBeNull()
    expect(screen.queryByText('UAV connected')).toBeNull()
  })

  it('shows no thermal camera controls (RGB camera only)', () => {
    render(<App />)
    expect(screen.queryByText(/thermal/i)).toBeNull()
  })

  it('offers no satellite imagery offline', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: 'Satellite' })).toHaveProperty('disabled', true)
  })
})

describe('App (demo)', () => {
  // Demo mode is read from the URL when App loads, so load a fresh copy with ?demo=true.
  let DemoApp: ComponentType
  beforeAll(async () => {
    window.history.replaceState(null, '', '/?demo=true')
    vi.resetModules()
    DemoApp = (await import('./App')).default
  })
  afterAll(() => window.history.replaceState(null, '', '/'))

  it('labels the target position as estimated with its uncertainty', () => {
    render(<DemoApp />)
    expect(detectionPanel().getByText('Estimated position (WGS84)')).toBeTruthy()
    expect(detectionPanel().getByText('± 6.5 m')).toBeTruthy()
  })

  it('pages through detections', () => {
    render(<DemoApp />)
    expect(detectionPanel().getByText('1 of 3')).toBeTruthy()
    expect(detectionPanel().getByRole('button', { name: 'Previous detection' })).toHaveProperty('disabled', true)

    fireEvent.click(detectionPanel().getByRole('button', { name: 'Next detection' }))
    expect(detectionPanel().getByText('2 of 3')).toBeTruthy()
    expect(detectionPanel().getByText('64%')).toBeTruthy()
  })

  it('has no thermal wording in the sample data', () => {
    render(<DemoApp />)
    expect(screen.queryByText(/thermal|heat source/i)).toBeNull()
  })

  it('confirms a target', () => {
    render(<DemoApp />)
    fireEvent.click(detectionPanel().getByRole('button', { name: 'Confirm Target' }))
    expect(detectionPanel().getByRole('button', { name: 'Target Confirmed' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('removes the camera box when a detection is dismissed', () => {
    render(<DemoApp />)
    const camera = within(screen.getByRole('region', { name: 'Camera feed' }))
    expect(camera.getByText('Possible Person 87%')).toBeTruthy()

    fireEvent.click(detectionPanel().getByRole('button', { name: 'Dismiss' }))
    expect(camera.queryByText('Possible Person 87%')).toBeNull()
  })

  it('filters mission events to warnings and alerts', () => {
    render(<DemoApp />)
    const events = within(screen.getByRole('region', { name: 'Mission events' }))
    expect(events.getByText('UAV connected')).toBeTruthy()

    fireEvent.change(events.getByRole('combobox', { name: 'Event filter' }), { target: { value: 'alerts' } })
    expect(events.queryByText('UAV connected')).toBeNull()
    expect(events.getByText('GPS signal degraded (HDOP 2.1)')).toBeTruthy()
  })
})
