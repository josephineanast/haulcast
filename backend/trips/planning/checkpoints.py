from dataclasses import dataclass
from datetime import datetime, timedelta

from .geometry import LatLon
from .hours_of_service import DrivingSchedule
from .route_path import RoutePath

CHECKPOINT_INTERVALS_MILES = (10, 25, 50)
MERGE_DISTANCE_MILES = 0.5


@dataclass(frozen=True)
class Checkpoint:
    index: int
    mile: float
    position: LatLon
    driving_seconds: float
    eta: datetime


def checkpoint_miles(total_miles: float, interval_miles: float) -> list[float]:
    if interval_miles <= 0:
        raise ValueError("Checkpoint interval must be positive")
    if total_miles <= 0:
        return [0.0]
    miles = [0.0]
    step = 1
    while step * interval_miles < total_miles - MERGE_DISTANCE_MILES:
        miles.append(float(step * interval_miles))
        step += 1
    miles.append(total_miles)
    return miles


def build_checkpoints(
    path: RoutePath,
    schedule: DrivingSchedule,
    departure_at: datetime,
    interval_miles: float,
) -> list[Checkpoint]:
    checkpoints = []
    for index, mile in enumerate(checkpoint_miles(path.total_miles, interval_miles)):
        driving = path.driving_seconds_at_mile(mile)
        checkpoints.append(
            Checkpoint(
                index=index,
                mile=mile,
                position=path.position_at_mile(mile),
                driving_seconds=driving,
                eta=departure_at + timedelta(seconds=schedule.elapsed_at(driving)),
            )
        )
    return checkpoints


def coverage_spans(checkpoint_miles_along: list[float]) -> list[float]:
    count = len(checkpoint_miles_along)
    if count == 1:
        return [0.0]
    spans = []
    for index, mile in enumerate(checkpoint_miles_along):
        start = mile if index == 0 else (checkpoint_miles_along[index - 1] + mile) / 2
        end = mile if index == count - 1 else (mile + checkpoint_miles_along[index + 1]) / 2
        spans.append(end - start)
    return spans
