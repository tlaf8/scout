import { cameraFootprint, destination } from './geometry'

const start = { lat: 51.1, lon: -114.1 }

describe('destination', () => {
  it('moves about 0.009° of latitude per km due north', () => {
    const p = destination(start, 0, 1000)
    expect(p.lat - start.lat).toBeCloseTo(0.008993, 5)
    expect(p.lon).toBeCloseTo(start.lon, 9)
  })

  it('moves west on a bearing of 270°', () => {
    const p = destination(start, 270, 500)
    expect(p.lon).toBeLessThan(start.lon)
    expect(p.lat).toBeCloseTo(start.lat, 4)
  })
})

describe('cameraFootprint', () => {
  it('is a closed wedge starting at the UAV', () => {
    const ring = cameraFootprint(start, 90, 20, 300, 4)
    expect(ring).toHaveLength(7)
    expect(ring[0]).toEqual(start)
    expect(ring[ring.length - 1]).toEqual(start)
    // heading east: every arc point lies east of the UAV
    ring.slice(1, -1).forEach((p) => expect(p.lon).toBeGreaterThan(start.lon))
  })
})
