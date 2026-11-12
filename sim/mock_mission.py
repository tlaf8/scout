"""
Preset lawnmower search pattern used by the mock mission runner in mavlink_bridge.py.

The route covers a ~1.5 km × 1 km area of Nose Hill Park, Calgary — the same
area the offline map tile covers. Four E–W strips, 300 m apart, at 50 m AGL
and 25 m/s. Full route completes in roughly 4–5 minutes.
"""
import math

# (lat, lon) in decimal degrees
WAYPOINTS = [
    (51.108,  -114.120),   # strip 1 west  (start)
    (51.108,  -114.099),   # strip 1 east
    (51.1107, -114.099),   # step north
    (51.1107, -114.120),   # strip 2 west
    (51.1134, -114.120),   # step north
    (51.1134, -114.099),   # strip 3 east
    (51.116,  -114.099),   # step north
    (51.116,  -114.120),   # strip 4 west  (end)
]

ALTITUDE_M = 50.0
SPEED_MPS  = 25.0   # ~90 km/h, typical fixed-wing cruise


def segment_m(a: tuple, b: tuple) -> float:
    """Ground distance in metres between two (lat, lon) points."""
    dlat = (b[0] - a[0]) * 111_320
    dlon = (b[1] - a[1]) * 111_320 * math.cos(math.radians(a[0]))
    return math.sqrt(dlat ** 2 + dlon ** 2)


def bearing(a: tuple, b: tuple) -> float:
    """True bearing in degrees (0 = north, clockwise) from point a to b."""
    dlat = b[0] - a[0]
    dlon = (b[1] - a[1]) * math.cos(math.radians(a[0]))
    return math.degrees(math.atan2(dlon, dlat)) % 360
