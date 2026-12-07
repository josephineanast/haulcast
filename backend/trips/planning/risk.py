from dataclasses import dataclass
from enum import IntEnum


class RiskLevel(IntEnum):
    LOW = 0
    MODERATE = 1
    HIGH = 2
    SEVERE = 3
    NO_TRAVEL = 4

    @property
    def slug(self) -> str:
        return self.name.lower()

    @property
    def label(self) -> str:
        return self.name.replace("_", " ").title()


@dataclass(frozen=True)
class Conditions:
    wind_mph: float | None
    gust_mph: float | None = None
    rain_in_per_hr: float | None = None
    snow_in_per_hr: float | None = None
    weather_code: int | None = None

    @property
    def is_empty(self) -> bool:
        return self.wind_mph is None and self.rain_in_per_hr is None and self.snow_in_per_hr is None


@dataclass(frozen=True)
class RiskAssessment:
    level: RiskLevel
    factors: dict[str, RiskLevel]
    load_adjusted: bool

    @property
    def limiting_factors(self) -> list[str]:
        if self.level == RiskLevel.LOW:
            return []
        return [name for name, level in self.factors.items() if level == self.level]


def classify_wind(mph: float) -> RiskLevel:
    if mph < 25:
        return RiskLevel.LOW
    if mph < 35:
        return RiskLevel.MODERATE
    if mph < 45:
        return RiskLevel.HIGH
    if mph < 55:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_rain(inches_per_hour: float) -> RiskLevel:
    if inches_per_hour < 0.10:
        return RiskLevel.LOW
    if inches_per_hour < 0.25:
        return RiskLevel.MODERATE
    if inches_per_hour < 0.50:
        return RiskLevel.HIGH
    if inches_per_hour <= 1.00:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def classify_snow(inches_per_hour: float) -> RiskLevel:
    if inches_per_hour < 0.5:
        return RiskLevel.LOW
    if inches_per_hour < 1.0:
        return RiskLevel.MODERATE
    if inches_per_hour < 2.0:
        return RiskLevel.HIGH
    if inches_per_hour <= 3.0:
        return RiskLevel.SEVERE
    return RiskLevel.NO_TRAVEL


def wind_level_for_load(mph: float, load_weight_lb: float) -> RiskLevel:
    level = classify_wind(mph)
    if level == RiskLevel.SEVERE and load_weight_lb > 30_000:
        return RiskLevel.NO_TRAVEL
    if level == RiskLevel.HIGH and load_weight_lb > 40_000:
        return RiskLevel.SEVERE
    return level


def assess(conditions: Conditions, load_weight_lb: float) -> RiskAssessment | None:
    if conditions.is_empty:
        return None
    factors: dict[str, RiskLevel] = {}
    load_adjusted = False
    if conditions.wind_mph is not None:
        wind = max(0.0, conditions.wind_mph)
        factors["wind"] = wind_level_for_load(wind, load_weight_lb)
        load_adjusted = factors["wind"] != classify_wind(wind)
    if conditions.rain_in_per_hr is not None:
        factors["rain"] = classify_rain(max(0.0, conditions.rain_in_per_hr))
    if conditions.snow_in_per_hr is not None:
        factors["snow"] = classify_snow(max(0.0, conditions.snow_in_per_hr))
    return RiskAssessment(max(factors.values()), factors, load_adjusted)
