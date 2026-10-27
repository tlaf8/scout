import { fireEvent, render, screen, within } from '@testing-library/react'
import App from './App'

// MapLibre needs WebGL, which jsdom lacks; the map itself is covered by offlineStyle tests.
vi.mock('./map/OfflineMap', () => ({ OfflineMap: () => <div data-testid="offline-map" /> }))

const detectionPanel = () => within(screen.getByRole('region', { name: 'Detection' }))

describe('App', () => {
  it('renders every area of the mission screen', () => {
    render(<App />)
    for (const name of ['Camera feed', 'Mission map', 'Detection', 'Mission events', 'Flight instruments']) {
      expect(screen.getByRole('region', { name })).toBeTruthy()
    }
    expect(screen.getByRole('complementary', { name: 'UAV status' })).toBeTruthy()
    expect(screen.getByText('Nose Hill Search')).toBeTruthy()
    expect(screen.getByText('SEARCHING')).toBeTruthy()
    expect(screen.getByText('10:24:17')).toBeTruthy()
  })

  it('labels the target position as estimated with its uncertainty', () => {
    render(<App />)
    expect(detectionPanel().getByText('Estimated position (WGS84)')).toBeTruthy()
    expect(detectionPanel().getByText('± 6.5 m')).toBeTruthy()
  })

  it('pages through detections', () => {
    render(<App />)
    expect(detectionPanel().getByText('1 of 3')).toBeTruthy()
    expect(detectionPanel().getByRole('button', { name: 'Previous detection' })).toHaveProperty('disabled', true)

    fireEvent.click(detectionPanel().getByRole('button', { name: 'Next detection' }))
    expect(detectionPanel().getByText('2 of 3')).toBeTruthy()
    expect(detectionPanel().getByText('Heat Source')).toBeTruthy()
  })

  it('confirms a target', () => {
    render(<App />)
    fireEvent.click(detectionPanel().getByRole('button', { name: 'Confirm Target' }))
    expect(detectionPanel().getByRole('button', { name: 'Target Confirmed' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('removes the camera box when a detection is dismissed', () => {
    render(<App />)
    const camera = within(screen.getByRole('region', { name: 'Camera feed' }))
    expect(camera.getByText('Possible Person 87%')).toBeTruthy()

    fireEvent.click(detectionPanel().getByRole('button', { name: 'Dismiss' }))
    expect(camera.queryByText('Possible Person 87%')).toBeNull()
  })

  it('offers no satellite imagery offline', () => {
    render(<App />)
    expect(screen.getByRole('button', { name: 'Satellite' })).toHaveProperty('disabled', true)
  })

  it('filters mission events to warnings and alerts', () => {
    render(<App />)
    const events = within(screen.getByRole('region', { name: 'Mission events' }))
    expect(events.getByText('UAV connected')).toBeTruthy()

    fireEvent.change(events.getByRole('combobox', { name: 'Event filter' }), { target: { value: 'alerts' } })
    expect(events.queryByText('UAV connected')).toBeNull()
    expect(events.getByText('GPS signal degraded (HDOP 2.1)')).toBeTruthy()
  })

  it('shows placeholders when no local images are provided', () => {
    render(<App />)
    expect(screen.getByText('RGB camera feed')).toBeTruthy()
  })
})
