import { expandingSquare, parallelTrack, perimeter, PRESETS, translate } from './presets'

const C = { lat: 51.113, lon: -114.11 }
const M_PER_DEG_LAT = 111_195
const mPerDegLon = (lat: number) => M_PER_DEG_LAT * Math.cos((lat * Math.PI) / 180)
const east = (p: { lon: number }) => (p.lon - C.lon) * mPerDegLon(C.lat)
const north = (p: { lat: number }) => (p.lat - C.lat) * M_PER_DEG_LAT

describe('parallelTrack', () => {
  const pts = parallelTrack(C, 600, 500, 100)

  it('has two waypoints per leg', () => {
    expect(pts).toHaveLength(14) // 7 legs across 600 m at 100 m spacing
  })

  it('alternates direction and is centred', () => {
    expect(north(pts[0])).toBeCloseTo(-250, 0)
    expect(north(pts[1])).toBeCloseTo(250, 0)
    expect(north(pts[2])).toBeCloseTo(250, 0)
    expect(north(pts[3])).toBeCloseTo(-250, 0)
    expect(east(pts[0])).toBeCloseTo(-300, 0)
    expect(east(pts.at(-1)!)).toBeCloseTo(300, 0)
  })

  it('spaces legs evenly', () => {
    expect(east(pts[2]) - east(pts[0])).toBeCloseTo(100, 0)
  })
})

describe('expandingSquare', () => {
  it('starts at the centre and grows 1,1,2,2…', () => {
    const pts = expandingSquare(C, 100, 4)
    expect(pts[0]).toEqual(C)
    expect(north(pts[1])).toBeCloseTo(100, 0)
    expect(east(pts[2])).toBeCloseTo(100, 0)
    expect(north(pts[3])).toBeCloseTo(-100, 0)
    expect(east(pts[4])).toBeCloseTo(-100, 0)
  })
})

describe('perimeter', () => {
  it('closes the box', () => {
    const pts = perimeter(C, 600, 400)
    expect(pts).toHaveLength(5)
    expect(pts[4]).toEqual(pts[0])
    expect(east(pts[2]) - east(pts[0])).toBeCloseTo(600, 0)
    expect(north(pts[1]) - north(pts[0])).toBeCloseTo(400, 0)
  })
})

describe('translate', () => {
  it('moves every point by the same delta', () => {
    const moved = translate([C, { lat: 51.12, lon: -114.1 }], C, { lat: 51.2, lon: -114.0 })
    expect(moved[0].lat).toBeCloseTo(51.2)
    expect(moved[0].lon).toBeCloseTo(-114.0)
    expect(moved[1].lat).toBeCloseTo(51.207)
    expect(moved[1].lon).toBeCloseTo(-113.99)
  })
})

describe('PRESETS', () => {
  it('every preset builds a flyable route', () => {
    for (const p of PRESETS) {
      const pts = p.build(C)
      expect(pts.length).toBeGreaterThanOrEqual(2)
      expect(pts.length).toBeLessThanOrEqual(200)
      for (const w of pts) {
        expect(Number.isFinite(w.lat) && Number.isFinite(w.lon)).toBe(true)
      }
    }
  })
})
