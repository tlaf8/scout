// Operator-facing text for mission upload/start failures reported by the bridge.

const MESSAGES: Record<string, string> = {
  not_connected: 'Not connected to the aircraft.',
  busy: 'Another upload is already in progress.',
  no_gps: 'Waiting for a GPS fix. Try again shortly.',
  position_not_ready: 'The autopilot is still working out its position. Try again shortly.',
  no_waypoints: 'The mission has no waypoints.',
  invalid_waypoint: 'The mission has an invalid waypoint.',
  invalid_altitude: 'A waypoint altitude is out of range (10–400 m).',
  too_many_waypoints: 'Too many waypoints (maximum 200).',
  upload_timeout: 'ArduPilot did not respond to the upload.',
  start_timeout_arming: 'The aircraft did not arm.',
  start_timeout_mode: 'The aircraft did not switch to AUTO.',
  arm_rejected: 'The aircraft refused to arm.',
  link_lost: 'The link to the aircraft was lost during upload.',
  gcs_timeout: 'No response from the bridge.',
  bridge_offline: 'The GCS is not connected to the bridge.',
  no_home: 'Waiting for the aircraft to report its takeoff/landing point.',
  battery_low: 'Battery is at or below the 25 % reserve. Charge or swap it before flying.',
}

export function missionErrorText(reason: string | undefined, errorCode: number): string {
  if (reason === 'mission_rejected') return `ArduPilot rejected the mission (code ${errorCode}).`
  return (reason && MESSAGES[reason]) ?? `Mission upload failed (code ${errorCode}).`
}
