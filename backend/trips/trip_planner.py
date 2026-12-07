import uuid
from dataclasses import dataclass, field
from datetime import datetime, timedelta

from django.core.cache import cache

from .planning.checkpoints import Checkpoint, build_checkpoints, coverage_spans
from .planning.corridor import CorridorGrid, build_corridor_grid
from .planning.forecast import choose_snap_step, snap
from .planning.geometry import LatLon
from .planning.hours_of_service import DrivingSchedule
from .planning.recommendation import (
    RankedRoute,
    RiskExposure,
    deciding_criterion,
    measure_exposure,
    rank_routes,
)
from .planning.risk import Conditions, RiskAssessment, RiskLevel, assess
from .planning.route_path import RouteCandidate
from .services.geocoding import Place
from .services.routing import EMPTY_TRACTOR_TRAILER_LB, RouteOptionsService
from .services.weather import OpenMeteoClient, floor_hour

WEATHER_LOOKUP_BUDGET = 400
SNAP_STEPS = (0.05, 0.1, 0.2, 0.25, 0.5, 1.0)
HEATMAP_HOURS = 48
TRIP_TTL_SECONDS = 3 * 60 * 60
FEDERAL_GROSS_LIMIT_LB = 80_000


@dataclass(frozen=True)
class TripRequest:
    origin: Place
    destination: Place
    departure_at: datetime
    load_weight_lb: float
    checkpoint_interval_miles: int
    hours_of_service: bool = True


@dataclass(frozen=True)
class AssessedCheckpoint:
    checkpoint: Checkpoint
    span_miles: float
    conditions: Conditions | None
    assessment: RiskAssessment | None


@dataclass(frozen=True)
class PlannedRoute:
    key: str
    candidate: RouteCandidate
    schedule: DrivingSchedule
    departure_at: datetime
    checkpoints: list[AssessedCheckpoint]
    exposure: RiskExposure

    @property
    def arrival_at(self) -> datetime:
        return self.departure_at + timedelta(seconds=self.schedule.total_elapsed_seconds)


@dataclass(frozen=True)
class TripPlan:
    trip_id: str
    request: TripRequest
    routes: list[PlannedRoute]
    ranking: list[str]
    deciding_criterion: str | None
    corridor: CorridorGrid
    notices: list[str] = field(default_factory=list)

    @property
    def recommended(self) -> PlannedRoute:
        return next(route for route in self.routes if route.key == self.ranking[0])


@dataclass(frozen=True)
class CorridorHeatmap:
    start_epoch: int
    step_degrees: float
    nodes: list[LatLon]
    risk: list[list[int | None]]
    wind_mph: list[list[float | None]]
    rain_in_per_hr: list[list[float | None]]
    snow_in_per_hr: list[list[float | None]]


class TripNotFound(Exception):
    pass


def _rounded(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


class TripPlanner:
    def __init__(self, route_options: RouteOptionsService | None = None, weather=None):
        self.route_options = route_options or RouteOptionsService()
        self.weather = weather or OpenMeteoClient()

    def plan(self, request: TripRequest) -> TripPlan:
        origin = LatLon(request.origin.lat, request.origin.lon)
        destination = LatLon(request.destination.lat, request.destination.lon)
        candidates = self.route_options.find(origin, destination, request.load_weight_lb)
        drafts = []
        for candidate in candidates:
            schedule = DrivingSchedule(
                candidate.path.total_driving_seconds, request.hours_of_service
            )
            checkpoints = build_checkpoints(
                candidate.path,
                schedule,
                request.departure_at,
                request.checkpoint_interval_miles,
            )
            drafts.append((candidate, schedule, checkpoints))

        all_checkpoints = [checkpoint for _, _, checkpoints in drafts for checkpoint in checkpoints]
        coordinates = [(c.position.lat, c.position.lon) for c in all_checkpoints]
        step = choose_snap_step(coordinates, WEATHER_LOOKUP_BUDGET, SNAP_STEPS)
        latest_eta = max(checkpoint.eta for checkpoint in all_checkpoints)
        forecasts = self.weather.hourly(
            [snap(lat, lon, step) for lat, lon in coordinates], request.departure_at, latest_eta
        )

        routes = []
        for number, (candidate, schedule, checkpoints) in enumerate(drafts, start=1):
            spans = coverage_spans([checkpoint.mile for checkpoint in checkpoints])
            assessed = []
            for checkpoint, span in zip(checkpoints, spans, strict=True):
                forecast = forecasts.get(
                    snap(checkpoint.position.lat, checkpoint.position.lon, step)
                )
                conditions = forecast.at(checkpoint.eta.timestamp()) if forecast else None
                assessment = (
                    assess(conditions, request.load_weight_lb) if conditions is not None else None
                )
                assessed.append(AssessedCheckpoint(checkpoint, span, conditions, assessment))
            exposure = measure_exposure([item.assessment for item in assessed], spans)
            routes.append(
                PlannedRoute(
                    f"route-{number}", candidate, schedule, request.departure_at, assessed, exposure
                )
            )

        ranked = rank_routes(
            [
                RankedRoute(route.key, route.exposure, route.schedule.total_elapsed_seconds)
                for route in routes
            ]
        )
        criterion = deciding_criterion(ranked[0], ranked[1]) if len(ranked) > 1 else None
        corridor = build_corridor_grid([route.candidate.path for route in routes])
        plan = TripPlan(
            trip_id=uuid.uuid4().hex,
            request=request,
            routes=routes,
            ranking=[item.key for item in ranked],
            deciding_criterion=criterion,
            corridor=corridor,
            notices=self._notices(request, routes),
        )
        self._remember(plan)
        return plan

    @staticmethod
    def _notices(request: TripRequest, routes: list[PlannedRoute]) -> list[str]:
        notices = []
        if any(route.candidate.provider != "valhalla-truck" for route in routes):
            notices.append(
                "Truck routing was unavailable, so routes and drive times use a car profile."
            )
        if len(routes) < 3:
            notices.append(
                f"Only {len(routes)} distinct route{'s' if len(routes) != 1 else ''} "
                "could be found between these places."
            )
        if request.load_weight_lb + EMPTY_TRACTOR_TRAILER_LB > FEDERAL_GROSS_LIMIT_LB:
            notices.append(
                "With a typical 35,000 lb tractor-trailer, this load is over the 80,000 lb "
                "federal gross limit and needs an overweight permit."
            )
        if any(route.exposure.unknown_miles > 0 for route in routes):
            notices.append(
                "Part of the trip is beyond the available forecast, so those miles are unrated."
            )
        if all(route.exposure.miles(RiskLevel.NO_TRAVEL) > 0 for route in routes):
            notices.append(
                "Every route crosses No Travel conditions at this departure time. "
                "Consider leaving later."
            )
        if any(route.candidate.has_ferry for route in routes):
            notices.append("At least one route includes a ferry crossing.")
        return notices

    @staticmethod
    def _remember(plan: TripPlan) -> None:
        cache.set(
            f"trip:{plan.trip_id}",
            {
                "departure_at": plan.request.departure_at.isoformat(),
                "load_weight_lb": plan.request.load_weight_lb,
                "step_degrees": plan.corridor.step_degrees,
                "nodes": [(node.lat, node.lon) for node in plan.corridor.nodes],
            },
            TRIP_TTL_SECONDS,
        )

    def corridor_heatmap(self, trip_id: str) -> CorridorHeatmap:
        stored = cache.get(f"trip:{trip_id}")
        if stored is None:
            raise TripNotFound(trip_id)
        start = floor_hour(datetime.fromisoformat(stored["departure_at"]))
        nodes = [tuple(node) for node in stored["nodes"]]
        forecasts = self.weather.hourly(nodes, start, start + timedelta(hours=HEATMAP_HOURS))
        load = stored["load_weight_lb"]
        risk, wind, rain, snow = [], [], [], []
        for node in nodes:
            forecast = forecasts.get(node)
            node_risk, node_wind, node_rain, node_snow = [], [], [], []
            for hour in range(HEATMAP_HOURS + 1):
                epoch = start.timestamp() + hour * 3600
                conditions = forecast.at(epoch) if forecast else None
                assessment = assess(conditions, load) if conditions is not None else None
                node_risk.append(assessment.level.value if assessment else None)
                node_wind.append(_rounded(conditions.wind_mph if conditions else None, 1))
                node_rain.append(_rounded(conditions.rain_in_per_hr if conditions else None, 3))
                node_snow.append(_rounded(conditions.snow_in_per_hr if conditions else None, 3))
            risk.append(node_risk)
            wind.append(node_wind)
            rain.append(node_rain)
            snow.append(node_snow)
        return CorridorHeatmap(
            start_epoch=int(start.timestamp()),
            step_degrees=stored["step_degrees"],
            nodes=[LatLon(lat, lon) for lat, lon in nodes],
            risk=risk,
            wind_mph=wind,
            rain_in_per_hr=rain,
            snow_in_per_hr=snow,
        )
