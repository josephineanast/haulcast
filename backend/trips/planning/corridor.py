import math
from dataclasses import dataclass

import numpy as np

from .geometry import MILES_PER_DEGREE_LAT, LatLon, as_array, nearest_distances, sample_along
from .route_path import RoutePath

GRID_STEPS_DEGREES = (0.1, 0.15, 0.2, 0.25, 0.3, 0.4, 0.5, 0.75, 1.0, 1.5, 2.0)
MAX_CANDIDATE_NODES = 60_000
SAMPLE_SPACING_MILES = 3.0


@dataclass(frozen=True)
class CorridorGrid:
    step_degrees: float
    nodes: list[LatLon]


def _route_samples(paths: list[RoutePath]) -> np.ndarray:
    samples: list[LatLon] = []
    for path in paths:
        count = max(2, math.ceil(path.total_miles / SAMPLE_SPACING_MILES) + 1)
        samples.extend(sample_along(path.points, path.miles, count))
    return as_array(samples)


def build_corridor_grid(
    paths: list[RoutePath], radius_miles: float = 30.0, max_nodes: int = 240
) -> CorridorGrid:
    samples = _route_samples(paths)
    pad_lat = radius_miles / MILES_PER_DEGREE_LAT
    widest_lat = float(np.clip(np.abs(samples[:, 0]).max(), 0, 85))
    pad_lon = radius_miles / (MILES_PER_DEGREE_LAT * math.cos(math.radians(widest_lat)))
    south, north = samples[:, 0].min() - pad_lat, samples[:, 0].max() + pad_lat
    west, east = samples[:, 1].min() - pad_lon, samples[:, 1].max() + pad_lon
    for step in GRID_STEPS_DEGREES:
        lats = np.arange(math.floor(south / step) * step, north + step, step)
        lons = np.arange(math.floor(west / step) * step, east + step, step)
        if len(lats) * len(lons) > MAX_CANDIDATE_NODES:
            continue
        grid = np.array(np.meshgrid(lats, lons, indexing="ij")).reshape(2, -1).T
        reach = radius_miles + step * MILES_PER_DEGREE_LAT * 0.75
        inside = grid[nearest_distances(grid, samples) <= reach]
        if len(inside) <= max_nodes:
            nodes = [LatLon(round(float(lat), 4), round(float(lon), 4)) for lat, lon in inside]
            return CorridorGrid(step, nodes)
    stride = max(1, math.ceil(len(samples) / max_nodes))
    thinned = samples[::stride][:max_nodes]
    return CorridorGrid(
        GRID_STEPS_DEGREES[-1], [LatLon(float(lat), float(lon)) for lat, lon in thinned]
    )
