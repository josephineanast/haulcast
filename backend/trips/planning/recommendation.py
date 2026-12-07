from dataclasses import dataclass

from .risk import RiskAssessment, RiskLevel

MILE_PRECISION = 1
SCORE_PRECISION = 3


@dataclass(frozen=True)
class RiskExposure:
    miles_by_level: dict[RiskLevel, float]
    unknown_miles: float
    average_score: float | None
    peak_level: RiskLevel | None

    @property
    def assessed_miles(self) -> float:
        return sum(self.miles_by_level.values())

    def miles(self, level: RiskLevel) -> float:
        return self.miles_by_level.get(level, 0.0)


@dataclass(frozen=True)
class RankedRoute:
    key: str
    exposure: RiskExposure
    elapsed_seconds: float


def measure_exposure(
    assessments: list[RiskAssessment | None], spans_miles: list[float]
) -> RiskExposure:
    miles_by_level = {level: 0.0 for level in RiskLevel}
    unknown = 0.0
    weighted = 0.0
    for assessment, span in zip(assessments, spans_miles, strict=True):
        if assessment is None:
            unknown += span
            continue
        miles_by_level[assessment.level] += span
        weighted += assessment.level.value * span
    assessed = sum(miles_by_level.values())
    known_levels = [assessment.level for assessment in assessments if assessment is not None]
    if assessed > 0:
        average = weighted / assessed
    elif known_levels:
        average = sum(level.value for level in known_levels) / len(known_levels)
    else:
        average = None
    return RiskExposure(
        miles_by_level=miles_by_level,
        unknown_miles=unknown,
        average_score=average,
        peak_level=max(known_levels) if known_levels else None,
    )


def _ranking_key(route: RankedRoute) -> tuple:
    exposure = route.exposure
    return (
        round(exposure.miles(RiskLevel.NO_TRAVEL), MILE_PRECISION),
        round(exposure.miles(RiskLevel.SEVERE), MILE_PRECISION),
        round(exposure.miles(RiskLevel.HIGH), MILE_PRECISION),
        round(
            exposure.average_score if exposure.average_score is not None else 0.0, SCORE_PRECISION
        ),
        round(exposure.unknown_miles, MILE_PRECISION),
        round(route.elapsed_seconds),
    )


CRITERIA = (
    "fewer no-travel miles",
    "fewer severe miles",
    "fewer high-risk miles",
    "lower average risk",
    "more of the trip inside the forecast window",
    "shorter travel time",
)


def rank_routes(routes: list[RankedRoute]) -> list[RankedRoute]:
    return sorted(routes, key=_ranking_key)


def deciding_criterion(best: RankedRoute, runner_up: RankedRoute) -> str | None:
    for criterion, best_value, other_value in zip(
        CRITERIA, _ranking_key(best), _ranking_key(runner_up), strict=True
    ):
        if best_value != other_value:
            return criterion
    return None
