import { missionErrorText } from './missionErrors'

describe('missionErrorText', () => {
  it('maps known bridge reasons', () => {
    expect(missionErrorText('no_gps', -1)).toBe('Waiting for a GPS fix. Try again shortly.')
    expect(missionErrorText('upload_timeout', -2)).toBe('ArduPilot did not respond to the upload.')
    expect(missionErrorText('position_not_ready', -1)).toBe(
      'The autopilot is still working out its position. Try again shortly.',
    )
  })

  it('includes the MAVLink code for rejected missions', () => {
    expect(missionErrorText('mission_rejected', 9)).toBe('ArduPilot rejected the mission (code 9).')
  })

  it('falls back to the code for unknown or missing reasons', () => {
    expect(missionErrorText('something_new', 3)).toBe('Mission upload failed (code 3).')
    expect(missionErrorText(undefined, 1)).toBe('Mission upload failed (code 1).')
  })
})
