import {
  figureEight, figureEightShape, MAX_PATTERN_WAYPOINTS, MIN_LENGTH_M, MIN_WIDTH_M, PRESETS,
  resizeArea, toLocal, translate, TURN_RADIUS_M, type SearchArea,
} from './presets'

const C = { lat: 51.113, lon: -114.11 }
const area = (widthM: number, lengthM: number, center = C): SearchArea => ({ center, widthM, lengthM })

describe('figureEight', () => {
  it('keeps the tightest turn above the aircraft turn radius at every width', () => {
    for (const w of [MIN_WIDTH_M, 300, 400, 1000, 5000]) {
      expect(figureEightShape(w).tipRadiusM).toBeGreaterThanOrEqual(TURN_RADIUS_M)
    }
  })

  it('stays inside the search area', () => {
    const a = area(400, 500)
    for (const p of figureEight(a)) {
      const { e, n } = toLocal(C, p)
      expect(Math.abs(e)).toBeLessThanOrEqual(200 + 0.5)
      expect(Math.abs(n)).toBeLessThanOrEqual(250 + 0.5)
    }
  })

  it('reaches both side edges and progresses from the south end to the north end', () => {
    const pts = figureEight(area(400, 500)).map((p) => toLocal(C, p))
    expect(Math.max(...pts.map((p) => p.e))).toBeCloseTo(200, 0)
    expect(Math.min(...pts.map((p) => p.e))).toBeCloseTo(-200, 0)
    expect(pts[0].n).toBeLessThan(-150)
    expect(pts.at(-1)!.n).toBeGreaterThan(150)
  })

  it('makes more loops for a longer area', () => {
    expect(figureEight(area(400, 1000)).length).toBeGreaterThan(figureEight(area(400, 500)).length)
  })

  it('never exceeds the upload limit, even for a huge area', () => {
    expect(figureEight(area(5000, 5000)).length).toBeLessThanOrEqual(MAX_PATTERN_WAYPOINTS)
  })

  it('still flies one figure-eight when the area is shorter than a loop', () => {
    expect(figureEight(area(400, MIN_LENGTH_M)).length).toBe(13)
  })
})

describe('resizeArea', () => {
  const a = area(400, 500)
  const at = (e: number, n: number) => ({ lat: C.lat + n / 111_195, lon: C.lon + e / (111_195 * Math.cos((C.lat * Math.PI) / 180)) })

  it('east edge makes it wider and keeps the west edge fixed', () => {
    const r = resizeArea(a, { sx: 1, sy: 0 }, at(300, 0))
    expect(r.widthM).toBeCloseTo(500, 0)
    expect(r.lengthM).toBe(500)
    expect(toLocal(C, r.center).e - r.widthM / 2).toBeCloseTo(-200, 0)
  })

  it('north edge makes it longer', () => {
    const r = resizeArea(a, { sx: 0, sy: 1 }, at(0, 450))
    expect(r.lengthM).toBeCloseTo(700, 0)
    expect(r.widthM).toBe(400)
  })

  it('a corner changes both', () => {
    const r = resizeArea(a, { sx: -1, sy: -1 }, at(-300, -400))
    expect(r.widthM).toBeCloseTo(500, 0)
    expect(r.lengthM).toBeCloseTo(650, 0)
  })

  it('cannot shrink below the minimum or flip inside out', () => {
    const r = resizeArea(a, { sx: 1, sy: 1 }, at(-900, -900))
    expect(r.widthM).toBeCloseTo(MIN_WIDTH_M, 0)
    expect(r.lengthM).toBeCloseTo(MIN_LENGTH_M, 0)
  })
})

describe('translate', () => {
  it('moves every point by the same delta', () => {
    const moved = translate([C, { lat: 51.12, lon: -114.1 }], C, { lat: 51.2, lon: -114.0 })
    expect(moved[0].lat).toBeCloseTo(51.2)
    expect(moved[1].lon).toBeCloseTo(-113.99)
  })
})

describe('PRESETS', () => {
  it('has only the progressive figure-eight', () => {
    expect(PRESETS.map((p) => p.id)).toEqual(['figure8'])
  })
})
