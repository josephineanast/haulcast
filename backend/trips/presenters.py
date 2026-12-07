from datetime import UTC, datetime, timedelta

from .planning.geometry import simplify_indices
from .planning.risk import RiskLevel
from .trip_planner import AssessedCheckpoint, CorridorHeatmap, PlannedRoute, TripPlan

GEOMETRY_POINT_BUDGET = 2500
SIMPLIFY_TOLERANCES_MILES = (0.02, 0.05, 0.1, 0.2, 0.4, 0.8)


def _iso(moment: datetime) -> str:
    return moment.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _round(value: float | None, digits: int) -> float | None:
    return None if value is None else round(value, digits)


def present_checkpoint(item: AssessedCheckpoint) -> dict:
    checkpoint, conditions, assessment = item.checkpoint, item.conditions, item.assessment
    return {
        "index": checkpoint.index,
        "mile": round(checkpoint.mile, 1),
        "lat": round(checkpoint.position.lat, 5),
        "lon": round(checkpoint.position.lon, 5),
        "eta": _iso(checkpoint.eta),
        "span_miles": round(item.span_miles, 2),
        "conditions": conditions
        and {
            "wind_mph": _round(conditions.wind_mph, 1),
            "gust_mph": _round(conditions.gust_mph, 1),
            "rain_in_per_hr": _round(conditions.rain_in_per_hr, 3),
            "snow_in_per_hr": _round(conditions.snow_in_per_hr, 3),
            "weather_code": conditions.weather_code,
        },
        "risk": assessment
        and {
            "level": assessment.level.slug,
            "score": assessment.level.value,
            "factors": {name: level.slug for name, level in assessment.factors.items()},
            "limiting_factors": assessment.limiting_factors,
            "load_adjusted": assessment.load_adjusted,
        },
    }


def _simplified(route: PlannedRoute) -> list[int]:
    points = route.candidate.path.points
    for tolerance in SIMPLIFY_TOLERANCES_MILES:
        indices = simplify_indices(points, tolerance)
        if len(indices) <= GEOMETRY_POINT_BUDGET:
            return indices
    return indices


def present_timeline(route: PlannedRoute) -> tuple[dict, list[dict]]:
    path, schedule = route.candidate.path, route.schedule
    vertices = [
        (path.driving_seconds[i], path.points[i], schedule.elapsed_at(path.driving_seconds[i]))
        for i in _simplified(route)
    ]
    rest_stops = []
    for stop in schedule.stops:
        mile = path.mile_at_driving_seconds(stop.after_driving_seconds)
        position = path.position_at_mile(mile)
        arrive = schedule.elapsed_at(stop.after_driving_seconds)
        leave = arrive + stop.duration_seconds
        vertices.append((stop.after_driving_seconds, position, arrive))
        vertices.append((stop.after_driving_seconds, position, leave))
        rest_stops.append(
            {
                "kind": stop.kind.value,
                "mile": round(mile, 1),
                "lat": round(position.lat, 5),
                "lon": round(position.lon, 5),
                "arrive_at": _iso(route.departure_at + timedelta(seconds=arrive)),
                "depart_at": _iso(route.departure_at + timedelta(seconds=leave)),
                "duration_seconds": round(stop.duration_seconds),
            }
        )
    vertices.sort(key=lambda vertex: (vertex[0], vertex[2]))
    geometry = {
        "coordinates": [[round(p.lon, 5), round(p.lat, 5)] for _, p, _ in vertices],
        "elapsed_seconds": [round(elapsed) for _, _, elapsed in vertices],
    }
    return geometry, rest_stops


def present_route(route: PlannedRoute, rank: int, fastest_key: str) -> dict:
    geometry, rest_stops = present_timeline(route)
    exposure = route.exposure
    path = route.candidate.path
    return {
        "key": route.key,
        "rank": rank,
        "is_fastest": route.key == fastest_key,
        "provider": route.candidate.provider,
        "road_names": route.candidate.road_names,
        "has_tolls": route.candidate.has_tolls,
        "has_ferry": route.candidate.has_ferry,
        "distance_miles": round(path.total_miles, 1),
        "driving_seconds": round(path.total_driving_seconds),
        "resting_seconds": round(route.schedule.resting_seconds),
        "elapsed_seconds": round(route.schedule.total_elapsed_seconds),
        "departure_at": _iso(route.departure_at),
        "arrival_at": _iso(route.arrival_at),
        "exposure": {
            "miles_by_level": {level.slug: round(exposure.miles(level), 1) for level in RiskLevel},
            "unknown_miles": round(exposure.unknown_miles, 1),
            "average_score": _round(exposure.average_score, 3),
            "peak_level": exposure.peak_level.slug if exposure.peak_level is not None else None,
        },
        "geometry": geometry,
        "rest_stops": rest_stops,
        "checkpoints": [present_checkpoint(item) for item in route.checkpoints],
    }


def present_trip(plan: TripPlan) -> dict:
    fastest = min(plan.routes, key=lambda route: route.schedule.total_elapsed_seconds)
    ranks = {key: position for position, key in enumerate(plan.ranking, start=1)}
    request = plan.request
    return {
        "trip_id": plan.trip_id,
        "origin": {
            "label": request.origin.label,
            "lat": request.origin.lat,
            "lon": request.origin.lon,
        },
        "destination": {
            "label": request.destination.label,
            "lat": request.destination.lat,
            "lon": request.destination.lon,
        },
        "departure_at": _iso(request.departure_at),
        "load_weight_lb": request.load_weight_lb,
        "checkpoint_interval_miles": request.checkpoint_interval_miles,
        "hours_of_service": request.hours_of_service,
        "recommended_key": plan.recommended.key,
        "deciding_criterion": plan.deciding_criterion,
        "notices": plan.notices,
        "routes": [present_route(route, ranks[route.key], fastest.key) for route in plan.routes],
    }


def present_heatmap(heatmap: CorridorHeatmap) -> dict:
    return {
        "start_at": _iso(datetime.fromtimestamp(heatmap.start_epoch, UTC)),
        "start_epoch": heatmap.start_epoch,
        "hours": len(heatmap.risk[0]) if heatmap.risk else 0,
        "step_degrees": heatmap.step_degrees,
        "nodes": [[node.lon, node.lat] for node in heatmap.nodes],
        "risk": heatmap.risk,
        "wind_mph": heatmap.wind_mph,
        "rain_in_per_hr": heatmap.rain_in_per_hr,
        "snow_in_per_hr": heatmap.snow_in_per_hr,
    }
