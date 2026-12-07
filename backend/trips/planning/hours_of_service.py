from dataclasses import dataclass
from enum import StrEnum

HOUR = 3600.0
DRIVING_BEFORE_BREAK = 8 * HOUR
BREAK_DURATION = 0.5 * HOUR
DRIVING_PER_SHIFT = 11 * HOUR
OFF_DUTY_DURATION = 10 * HOUR


class StopKind(StrEnum):
    BREAK = "break"
    OFF_DUTY = "off_duty"


@dataclass(frozen=True)
class RestStop:
    kind: StopKind
    after_driving_seconds: float
    duration_seconds: float


class DrivingSchedule:
    def __init__(self, total_driving_seconds: float, enforce_hours_of_service: bool = True):
        self.total_driving_seconds = max(0.0, total_driving_seconds)
        self.stops = (
            self._plan_stops(self.total_driving_seconds) if enforce_hours_of_service else []
        )

    @staticmethod
    def _plan_stops(total: float) -> list[RestStop]:
        stops: list[RestStop] = []
        driven = 0.0
        driven_this_shift = 0.0
        while True:
            until_shift_end = DRIVING_PER_SHIFT - driven_this_shift
            ends_shift = until_shift_end <= DRIVING_BEFORE_BREAK
            stretch = until_shift_end if ends_shift else DRIVING_BEFORE_BREAK
            if driven + stretch >= total:
                return stops
            driven += stretch
            if ends_shift:
                stops.append(RestStop(StopKind.OFF_DUTY, driven, OFF_DUTY_DURATION))
                driven_this_shift = 0.0
            else:
                stops.append(RestStop(StopKind.BREAK, driven, BREAK_DURATION))
                driven_this_shift += stretch

    def elapsed_at(self, driving_seconds: float) -> float:
        resting = sum(
            stop.duration_seconds
            for stop in self.stops
            if stop.after_driving_seconds < driving_seconds
        )
        return driving_seconds + resting

    @property
    def total_elapsed_seconds(self) -> float:
        return self.elapsed_at(self.total_driving_seconds)

    @property
    def resting_seconds(self) -> float:
        return sum(stop.duration_seconds for stop in self.stops)
