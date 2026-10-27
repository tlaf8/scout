import { staticMission as m } from '../mock/staticMission'
import { isInsideOfflineArea, offlineStyle } from './offlineStyle'

const ORIGIN = 'http://localhost:5173'

describe('offlineStyle', () => {
  it('only references local files, so the map works without internet', () => {
    const urls = JSON.stringify(offlineStyle(ORIGIN)).match(/https?:\/\/[^"\\/]+/g) ?? []
    expect(urls.length).toBeGreaterThan(0)
    urls.forEach((u) => expect(u).toBe(ORIGIN))
  })

  it('uses the downloaded PMTiles file with OSM attribution', () => {
    const source = offlineStyle(ORIGIN).sources.protomaps
    expect(source).toMatchObject({ type: 'vector', url: `pmtiles://${ORIGIN}/map/calgary.pmtiles` })
    expect(JSON.stringify(source)).toContain('OpenStreetMap')
  })
})

describe('mission data', () => {
  it('lies inside the downloaded Calgary area', () => {
    const points = [m.uav.position, ...m.track, ...m.waypoints, ...m.detections.map((d) => d.estimatedPosition)]
    points.forEach((p) => expect(isInsideOfflineArea(p)).toBe(true))
    expect(isInsideOfflineArea({ lat: 51.18, lon: -115.57 })).toBe(false) // Banff
  })
})
