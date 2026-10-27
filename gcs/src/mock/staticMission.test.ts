import { staticMission as m } from './staticMission'

describe('staticMission', () => {
  it('lists detections newest first, each with an estimated position and uncertainty', () => {
    const times = m.detections.map((d) => Date.parse(d.capturedAt))
    expect([...times].sort((a, b) => b - a)).toEqual(times)
    m.detections.forEach((d) => {
      expect(d.estimatedPosition.uncertaintyM).toBeGreaterThan(0)
      expect(d.confidence).toBeGreaterThan(0)
      expect(d.confidence).toBeLessThanOrEqual(1)
    })
  })

  it('keeps events in chronological order', () => {
    const times = m.events.map((e) => Date.parse(e.time))
    expect([...times].sort((a, b) => a - b)).toEqual(times)
  })

  it('places the UAV on its flight track', () => {
    expect(m.track).toContainEqual(m.uav.position)
  })
})
