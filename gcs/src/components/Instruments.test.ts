import { gaugeAngle } from './Instruments'

describe('gaugeAngle', () => {
  it('maps the range onto a 270° dial centred on straight up', () => {
    expect(gaugeAngle(0, 0, 200)).toBe(-135)
    expect(gaugeAngle(100, 0, 200)).toBe(0)
    expect(gaugeAngle(200, 0, 200)).toBe(135)
  })

  it('clamps values outside the range', () => {
    expect(gaugeAngle(-10, 0, 200)).toBe(-135)
    expect(gaugeAngle(500, 0, 200)).toBe(135)
  })
})
