// Static mission data for the UI prototype: a search over Nose Hill Park, Calgary (inside the
// offline map area). Replace this module with live telemetry and detections later.
import type { Mission } from '../types'

export const staticMission: Mission = {
  name: 'Nose Hill Search',
  state: 'SEARCHING',
  now: '2026-10-26T16:24:17Z',
  timeZone: 'America/Edmonton',

  uav: {
    connected: true,
    batteryPct: 68,
    batteryMinutes: 22,
    gps: { fix: 'degraded', hdop: 2.1, accuracyM: 4.8 },
    position: { lat: 51.11682, lon: -114.12047 },
    altitudeAglM: 120,
    groundSpeedMps: 12.4,
    headingDeg: 248,
    link: { quality: 'good', latencyMs: 28 },
    mode: 'Auto (Search)',
  },

  payload: {
    rgb: { state: 'streaming', resolution: '1080p', fps: 30 },
    thermal: { state: 'available' },
    detector: { state: 'ready' },
  },

  camera: { src: '/local/camera.jpg', halfFovDeg: 24, rangeM: 260 },

  detections: [
    {
      id: 'det-0003',
      label: 'Possible Person',
      class: 'person',
      sensor: 'rgb',
      confidence: 0.87,
      bbox: { x: 0.53, y: 0.5, w: 0.06, h: 0.17 },
      capturedAt: '2026-10-26T16:23:41Z',
      estimatedPosition: { lat: 51.1118, lon: -114.1115, uncertaintyM: 6.5 },
      snapshotSrc: '/local/snapshot-1.jpg',
    },
    {
      id: 'det-0002',
      label: 'Heat Source',
      class: 'heat_source',
      sensor: 'thermal',
      confidence: 0.64,
      bbox: { x: 0.3, y: 0.56, w: 0.05, h: 0.09 },
      capturedAt: '2026-10-26T16:20:10Z',
      estimatedPosition: { lat: 51.1152, lon: -114.102, uncertaintyM: 9 },
      snapshotSrc: '/local/snapshot-2.jpg',
    },
    {
      id: 'det-0001',
      label: 'Possible Person',
      class: 'person',
      sensor: 'rgb',
      confidence: 0.58,
      bbox: { x: 0.68, y: 0.4, w: 0.04, h: 0.12 },
      capturedAt: '2026-10-26T16:18:32Z',
      estimatedPosition: { lat: 51.109, lon: -114.1165, uncertaintyM: 12 },
      snapshotSrc: '/local/snapshot-3.jpg',
    },
  ],

  events: [
    { id: 'evt-1', time: '2026-10-26T16:12:04Z', tone: 'ok', message: 'UAV connected' },
    { id: 'evt-2', time: '2026-10-26T16:12:18Z', tone: 'ok', message: 'Search pattern started' },
    { id: 'evt-3', time: '2026-10-26T16:18:32Z', tone: 'crit', message: 'Possible person detected (58%)' },
    { id: 'evt-4', time: '2026-10-26T16:20:10Z', tone: 'warn', message: 'Heat source detected (64%)' },
    { id: 'evt-5', time: '2026-10-26T16:23:41Z', tone: 'crit', message: 'Possible person detected (87%)' },
    { id: 'evt-6', time: '2026-10-26T16:23:58Z', tone: 'warn', message: 'GPS signal degraded (HDOP 2.1)' },
  ],

  track: [
    { lat: 51.1095, lon: -114.123 },
    { lat: 51.1125, lon: -114.1255 },
    { lat: 51.1155, lon: -114.1225 },
    { lat: 51.11682, lon: -114.12047 },
    { lat: 51.118, lon: -114.115 },
    { lat: 51.1188, lon: -114.106 },
    { lat: 51.118, lon: -114.098 },
    { lat: 51.1155, lon: -114.0955 },
    { lat: 51.1125, lon: -114.098 },
    { lat: 51.1118, lon: -114.103 },
    { lat: 51.1095, lon: -114.106 },
    { lat: 51.1075, lon: -114.113 },
    { lat: 51.108, lon: -114.119 },
  ],
  waypoints: [
    { lat: 51.1125, lon: -114.1255 },
    { lat: 51.1188, lon: -114.106 },
    { lat: 51.1125, lon: -114.098 },
    { lat: 51.1075, lon: -114.113 },
  ],
}
