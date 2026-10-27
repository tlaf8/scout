import { formatDate, formatLat, formatLon, formatPercent, formatTime, toKmh } from './format'

describe('format', () => {
  it('formats coordinates with hemispheres', () => {
    expect(formatLat(51.11682)).toBe('51.116820° N')
    expect(formatLon(-114.12047)).toBe('114.120470° W')
    expect(formatLat(-33.5, 2)).toBe('33.50° S')
  })

  it('formats time and date in the mission time zone', () => {
    expect(formatTime('2026-10-26T16:24:17Z', 'America/Edmonton')).toBe('10:24:17')
    expect(formatTime('2026-10-26T06:05:09Z', 'UTC')).toBe('06:05:09')
    expect(formatDate('2026-10-26T16:24:17Z', 'America/Edmonton')).toBe('Oct 26, 2026')
  })

  it('formats percent and speed', () => {
    expect(formatPercent(0.87)).toBe('87%')
    expect(toKmh(12.4)).toBe('44.6')
  })
})
