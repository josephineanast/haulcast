from dataclasses import dataclass, field

from .geometry import LatLon, cumulative_miles, haversine_miles, interpolate_series, locate_on_path

BACKTRACK_TOLERANCE_MILES = 0.03


@dataclass(frozen=True)
class RoutePath:
    points: list[LatLon]
    miles: list[float]
    driving_seconds: list[float]

    @classmethod
    def from_segment_times(cls, points: list[LatLon], segment_seconds: list[float]) -> "RoutePath":
        if len(points) < 2:
            raise ValueError("A route needs at least two points")
        if len(segment_seconds) != len(points) - 1:
            raise ValueError("Each segment needs a duration")
        elapsed = [0.0]
        for seconds in segment_seconds:
            elapsed.append(elapsed[-1] + max(0.0, seconds))
        return cls(points, cumulative_miles(points), elapsed)

    @classmethod
    def from_total_time(cls, points: list[LatLon], total_seconds: float) -> "RoutePath":
        miles = cumulative_miles(points)
        total_miles = miles[-1]
        if total_miles == 0:
            elapsed = [total_seconds * i / (len(points) - 1) for i in range(len(points))]
        else:
            elapsed = [total_seconds * mile / total_miles for mile in miles]
        return cls(points, miles, elapsed)

    @property
    def total_miles(self) -> float:
        return self.miles[-1]

    @property
    def total_driving_seconds(self) -> float:
        return self.driving_seconds[-1]

    def position_at_mile(self, mile: float) -> LatLon:
        return locate_on_path(self.points, self.miles, mile)

    def driving_seconds_at_mile(self, mile: float) -> float:
        return interpolate_series(self.miles, self.driving_seconds, mile)

    def mile_at_driving_seconds(self, seconds: float) -> float:
        return interpolate_series(self.driving_seconds, self.miles, seconds)

    @property
    def segment_seconds(self) -> list[float]:
        return [b - a for a, b in zip(self.driving_seconds, self.driving_seconds[1:], strict=False)]

    def then(self, following: "RoutePath") -> "RoutePath":
        head_points, head_seconds = list(self.points), self.segment_seconds
        tail_points, tail_seconds = list(following.points), following.segment_seconds
        overlap = 0
        while (
            overlap + 2 < len(head_points)
            and overlap + 2 < len(tail_points)
            and haversine_miles(head_points[-2 - overlap], tail_points[1 + overlap])
            <= BACKTRACK_TOLERANCE_MILES
        ):
            overlap += 1
        if overlap:
            head_points, head_seconds = head_points[:-overlap], head_seconds[:-overlap]
            tail_points, tail_seconds = tail_points[overlap:], tail_seconds[overlap:]
        if haversine_miles(head_points[-1], tail_points[0]) <= BACKTRACK_TOLERANCE_MILES:
            return RoutePath.from_segment_times(
                head_points + tail_points[1:], head_seconds + tail_seconds
            )
        return RoutePath.from_segment_times(
            head_points + tail_points, head_seconds + [0.0] + tail_seconds
        )


@dataclass(frozen=True)
class RouteCandidate:
    path: RoutePath
    provider: str
    road_names: list[str] = field(default_factory=list)
    has_tolls: bool = False
    has_ferry: bool = False
