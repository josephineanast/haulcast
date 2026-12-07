import math
from bisect import bisect_left, bisect_right
from dataclasses import dataclass

import numpy as np

EARTH_RADIUS_MILES = 3958.7613
MILES_PER_DEGREE_LAT = 69.0


@dataclass(frozen=True, slots=True)
class LatLon:
    lat: float
    lon: float


def haversine_miles(a: LatLon, b: LatLon) -> float:
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    d_lat = lat2 - lat1
    d_lon = math.radians(b.lon - a.lon)
    h = math.sin(d_lat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(d_lon / 2) ** 2
    return 2 * EARTH_RADIUS_MILES * math.asin(min(1.0, math.sqrt(h)))


def initial_bearing(a: LatLon, b: LatLon) -> float:
    lat1, lat2 = math.radians(a.lat), math.radians(b.lat)
    d_lon = math.radians(b.lon - a.lon)
    x = math.sin(d_lon) * math.cos(lat2)
    y = math.cos(lat1) * math.sin(lat2) - math.sin(lat1) * math.cos(lat2) * math.cos(d_lon)
    return (math.degrees(math.atan2(x, y)) + 360) % 360


def project(origin: LatLon, bearing_degrees: float, miles: float) -> LatLon:
    angular = miles / EARTH_RADIUS_MILES
    bearing = math.radians(bearing_degrees)
    lat1, lon1 = math.radians(origin.lat), math.radians(origin.lon)
    lat2 = math.asin(
        math.sin(lat1) * math.cos(angular) + math.cos(lat1) * math.sin(angular) * math.cos(bearing)
    )
    lon2 = lon1 + math.atan2(
        math.sin(bearing) * math.sin(angular) * math.cos(lat1),
        math.cos(angular) - math.sin(lat1) * math.sin(lat2),
    )
    return LatLon(math.degrees(lat2), (math.degrees(lon2) + 540) % 360 - 180)


def decode_polyline(encoded: str, precision: int = 6) -> list[LatLon]:
    factor = 10**precision
    points: list[LatLon] = []
    index = lat = lon = 0
    length = len(encoded)
    while index < length:
        deltas = []
        for _ in range(2):
            shift = result = 0
            while True:
                byte = ord(encoded[index]) - 63
                index += 1
                result |= (byte & 0x1F) << shift
                shift += 5
                if byte < 0x20:
                    break
            deltas.append(~(result >> 1) if result & 1 else result >> 1)
        lat += deltas[0]
        lon += deltas[1]
        points.append(LatLon(lat / factor, lon / factor))
    return points


def cumulative_miles(points: list[LatLon]) -> list[float]:
    totals = [0.0]
    for previous, current in zip(points, points[1:], strict=False):
        totals.append(totals[-1] + haversine_miles(previous, current))
    return totals


def interpolate_point(a: LatLon, b: LatLon, fraction: float) -> LatLon:
    return LatLon(a.lat + (b.lat - a.lat) * fraction, a.lon + (b.lon - a.lon) * fraction)


def interpolate_series(xs: list[float], ys: list[float], x: float) -> float:
    if x <= xs[0]:
        return ys[0]
    if x >= xs[-1]:
        return ys[-1]
    upper = bisect_right(xs, x)
    lower = upper - 1
    span = xs[upper] - xs[lower]
    if span <= 0:
        return ys[upper]
    return ys[lower] + (ys[upper] - ys[lower]) * (x - xs[lower]) / span


def locate_on_path(points: list[LatLon], miles: list[float], mile: float) -> LatLon:
    if mile <= 0:
        return points[0]
    if mile >= miles[-1]:
        return points[-1]
    upper = bisect_left(miles, mile)
    lower = upper - 1
    span = miles[upper] - miles[lower]
    fraction = 0.0 if span <= 0 else (mile - miles[lower]) / span
    return interpolate_point(points[lower], points[upper], fraction)


def _local_xy(point: LatLon, reference_lat: float) -> tuple[float, float]:
    return (
        point.lon * MILES_PER_DEGREE_LAT * math.cos(math.radians(reference_lat)),
        point.lat * MILES_PER_DEGREE_LAT,
    )


def _segment_distance(p: LatLon, a: LatLon, b: LatLon) -> float:
    ref = (a.lat + b.lat) / 2
    px, py = _local_xy(p, ref)
    ax, ay = _local_xy(a, ref)
    bx, by = _local_xy(b, ref)
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    if length_sq == 0:
        return math.hypot(px - ax, py - ay)
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
    return math.hypot(px - (ax + t * dx), py - (ay + t * dy))


def simplify_indices(points: list[LatLon], tolerance_miles: float) -> list[int]:
    if len(points) < 3:
        return list(range(len(points)))
    keep = [False] * len(points)
    keep[0] = keep[-1] = True
    stack = [(0, len(points) - 1)]
    while stack:
        start, end = stack.pop()
        farthest, farthest_distance = -1, tolerance_miles
        for index in range(start + 1, end):
            distance = _segment_distance(points[index], points[start], points[end])
            if distance > farthest_distance:
                farthest, farthest_distance = index, distance
        if farthest != -1:
            keep[farthest] = True
            stack.append((start, farthest))
            stack.append((farthest, end))
    return [index for index, kept in enumerate(keep) if kept]


def sample_along(points: list[LatLon], miles: list[float], count: int) -> list[LatLon]:
    if count <= 1 or miles[-1] == 0:
        return [points[0]]
    step = miles[-1] / (count - 1)
    return [locate_on_path(points, miles, step * i) for i in range(count)]


def as_array(points: list[LatLon]) -> np.ndarray:
    return np.array([[point.lat, point.lon] for point in points], dtype=float).reshape(-1, 2)


def nearest_distances(probes: np.ndarray, targets: np.ndarray, chunk: int = 1024) -> np.ndarray:
    nearest = np.full(len(probes), np.inf)
    for start in range(0, len(probes), chunk):
        block = probes[start : start + chunk]
        mean_lat = np.radians((block[:, None, 0] + targets[None, :, 0]) / 2)
        dy = (block[:, None, 0] - targets[None, :, 0]) * MILES_PER_DEGREE_LAT
        d_lon = (block[:, None, 1] - targets[None, :, 1] + 180) % 360 - 180
        dx = d_lon * MILES_PER_DEGREE_LAT * np.cos(mean_lat)
        nearest[start : start + chunk] = np.sqrt(dx**2 + dy**2).min(axis=1)
    return nearest
