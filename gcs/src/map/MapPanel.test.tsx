import { fireEvent, render, screen } from '@testing-library/react'
import { MapPanel } from './MapPanel'

vi.mock('./OfflineMap', () => ({
  OfflineMap: (p: { homeDraggable?: boolean; onHomeClick?: () => void; onHomeDrop?: (ll: { lat: number; lon: number }) => void }) => (
    <div>
      <button onClick={p.onHomeClick}>home-marker</button>
      <span>{p.homeDraggable ? 'draggable' : 'fixed'}</span>
      <button onClick={() => p.onHomeDrop?.({ lat: 51.2, lon: -114.2 })}>drop-home</button>
    </div>
  ),
}))

const base = { uav: { position: { lat: 51.1, lon: -114.1 }, headingDeg: 0 }, track: [], waypoints: [], detections: [] }

describe('MapPanel home point', () => {
  it('legend shows UAV without "(You)" and a takeoff/landing entry', () => {
    render(<MapPanel {...base} />)
    const legend = screen.getByRole('list', { name: 'Map legend' })
    expect(legend.textContent).toContain('UAV')
    expect(legend.textContent).not.toContain('(You)')
    expect(legend.textContent).toContain('Takeoff / Landing')
  })

  it('asks for confirmation before the marker can be moved', () => {
    const onSetHome = vi.fn()
    render(<MapPanel {...base} onSetHome={onSetHome} />)
    fireEvent.click(screen.getByText('home-marker'))
    expect(screen.getByRole('alertdialog')).toBeTruthy()
    expect(screen.getByText('fixed')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Move' }))
    expect(screen.getByText('draggable')).toBeTruthy()
    fireEvent.click(screen.getByText('drop-home'))
    expect(onSetHome).toHaveBeenCalledWith({ lat: 51.2, lon: -114.2 })
    expect(screen.getByText('fixed')).toBeTruthy()
  })

  it('cancel leaves home unchanged', () => {
    const onSetHome = vi.fn()
    render(<MapPanel {...base} onSetHome={onSetHome} />)
    fireEvent.click(screen.getByText('home-marker'))
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(screen.getByText('fixed')).toBeTruthy()
    expect(onSetHome).not.toHaveBeenCalled()
  })

  it('does not offer moving home when the bridge is offline', () => {
    render(<MapPanel {...base} />)
    fireEvent.click(screen.getByText('home-marker'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })
})
