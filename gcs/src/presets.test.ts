import {
  figureEight, figureEightShape, MAX_PATTERN_WAYPOINTS, MIN_LENGTH_M, MIN_WIDTH_M, PRESETS,
  resizeArea, toLocal, translate, TURN_RADIUS_M, type SearchArea,
} from './presets'

const C = { lat: 51.113, lon: -114.11 }
const area = (widthM: number, lengthM: number, center = C): SearchArea => ({ center, widthM, lengthM })

describe('figureEight (overlapping figure-eights)', () => {
  const shape = figureEightShape()
  const local = (a: SearchArea) => figureEight(a).map((p) => toLocal(a.center, p))

  it('sizes every turn at or above the aircraft turn radius', () => {
    expect(shape.rowStepM / 2).toBeGreaterThanOrEqual(TURN_RADIUS_M)      // row-to-row loops
    expect(shape.waveHeightM / 2).toBeGreaterThanOrEqual(TURN_RADIUS_M)   // end-of-row reversal
    const crest = shape.minHalfWaveM ** 2 / (Math.PI ** 2 * (shape.waveHeightM / 2))
    expect(crest).toBeGreaterThanOrEqual(TURN_RADIUS_M)                   // wave crests
  })

  it('rows touch, so neighbouring eights share their edges', () => {
    expect(shape.waveHeightM).toBeGreaterThanOrEqual(shape.rowStepM)
  })

  it('stays inside the search area', () => {
    for (const a of [area(1200, 600), area(MIN_WIDTH_M, MIN_LENGTH_M), area(3000, 2000)]) {
      for (const p of local(a)) {
        expect(Math.abs(p.e)).toBeLessThanOrEqual(a.widthM / 2 + 0.5)
        expect(Math.abs(p.n)).toBeLessThanOrEqual(a.lengthM / 2 + 0.5)
      }
    }
  })

  it('is one continuous path with no jumps', () => {
    const pts = local(area(1200, 600))
    for (let i = 1; i < pts.length; i++) {
      expect(Math.hypot(pts[i].e - pts[i - 1].e, pts[i].n - pts[i - 1].n)).toBeLessThan(120)
    }
  })

  it('starts bottom-left, flies each row east then west, and finishes at the top on the west side', () => {
    const pts = local(area(1200, 600))
    expect(pts[0].e).toBeLessThan(0)
    expect(pts[0].n).toBeLessThan(0)
    expect(pts.at(-1)!.e).toBeLessThan(0)
    expect(pts.at(-1)!.n).toBeGreaterThan(0)
  })

  it('only turns around at the east and west edges (no turn-backs mid-row)', () => {
    const pts = local(area(1200, 600))
    const a = area(1200, 600)
    const edge = a.widthM / 2 - figureEightShape().waveHeightM // inside the end loops
    for (let i = 2; i < pts.length; i++) {
      const d1 = pts[i - 1].e - pts[i - 2].e
      const d2 = pts[i].e - pts[i - 1].e
      if (Math.abs(pts[i - 1].e) < edge) expect(Math.sign(d1)).toBe(Math.sign(d2))
    }
  })

  it('a longer or wider area gets a longer route', () => {
    const length = (a: SearchArea) => {
      const pts = local(a)
      return pts.slice(1).reduce((d, p, i) => d + Math.hypot(p.e - pts[i].e, p.n - pts[i].n), 0)
    }
    // Small enough to stay under the waypoint cap, where the pattern would be scaled up instead.
    const base = length(area(600, 300))
    expect(length(area(600, 500))).toBeGreaterThan(base * 1.3)
    expect(length(area(900, 300))).toBeGreaterThan(base * 1.3)
  })

  it('never exceeds the upload limit, even for a huge area', () => {
    expect(figureEight(area(5000, 5000)).length).toBeLessThanOrEqual(MAX_PATTERN_WAYPOINTS)
  })

  it('the smallest allowed area still produces a flyable row', () => {
    expect(figureEight(area(MIN_WIDTH_M, MIN_LENGTH_M)).length).toBeGreaterThan(4)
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
    const r = resizeArea(a, { sx: 1, sy: 1 }, at(-2000, -2000))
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
  it('has only the overlapping figure-eights pattern', () => {
    expect(PRESETS.map((p) => p.id)).toEqual(['figure8'])
  })
})
