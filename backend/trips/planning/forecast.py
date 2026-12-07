import math
from dataclasses import dataclass

from .risk import Conditions

HOUR_SECONDS = 3600


def _value(series: list[float | None], index: int) -> float | None:
    if 0 <= index < len(series):
        return series[index]
    return None


def _blend(first: float | None, second: float | None, weight: float) -> float | None:
    if first is None:
        return second
    if second is None:
        return first
    return first + (second - first) * weight


@dataclass(frozen=True)
class HourlyForecast:
    start_epoch: int
    wind_mph: list[float | None]
    gust_mph: list[float | None]
    rain_in_per_hr: list[float | None]
    snow_in_per_hr: list[float | None]
    weather_code: list[int | None]

    @property
    def hours(self) -> int:
        return len(self.wind_mph)

    @property
    def end_epoch(self) -> int:
        return self.start_epoch + (self.hours - 1) * HOUR_SECONDS

    def covers(self, epoch: float) -> bool:
        return self.hours > 0 and self.start_epoch <= epoch <= self.end_epoch

    def at(self, epoch: float) -> Conditions | None:
        if not self.covers(epoch):
            return None
        offset = (epoch - self.start_epoch) / HOUR_SECONDS
        lower = math.floor(offset)
        weight = offset - lower
        bucket = math.ceil(offset)
        return Conditions(
            wind_mph=_blend(_value(self.wind_mph, lower), _value(self.wind_mph, lower + 1), weight),
            gust_mph=_blend(_value(self.gust_mph, lower), _value(self.gust_mph, lower + 1), weight),
            rain_in_per_hr=_value(self.rain_in_per_hr, bucket),
            snow_in_per_hr=_value(self.snow_in_per_hr, bucket),
            weather_code=_value(self.weather_code, bucket),
        )

    def at_hour(self, index: int) -> Conditions | None:
        if not 0 <= index < self.hours:
            return None
        return Conditions(
            wind_mph=self.wind_mph[index],
            gust_mph=self.gust_mph[index],
            rain_in_per_hr=self.rain_in_per_hr[index],
            snow_in_per_hr=self.snow_in_per_hr[index],
            weather_code=self.weather_code[index],
        )


def snap(lat: float, lon: float, step: float) -> tuple[float, float]:
    return (round(round(lat / step) * step, 4), round(round(lon / step) * step, 4))


def choose_snap_step(
    coordinates: list[tuple[float, float]], budget: int, steps: tuple[float, ...]
) -> float:
    for step in steps:
        if len({snap(lat, lon, step) for lat, lon in coordinates}) <= budget:
            return step
    return steps[-1]
