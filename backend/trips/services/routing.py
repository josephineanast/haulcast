import math
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from functools import reduce

import requests
from django.conf import settings

from ..planning.geometry import (
    LatLon,
    as_array,
    decode_polyline,
    haversine_miles,
    initial_bearing,
    nearest_distances,
    project,
    sample_along,
)
from ..planning.route_path import RouteCandidate, RoutePath
from .http import UpstreamError, build_session

POUNDS_PER_METRIC_TON = 2204.62
EMPTY_TRACTOR_TRAILER_LB = 35_000
NO_ROUTE_ERROR_CODES = {170, 171, 442, 443}
DISTANCE_LIMIT_ERROR_CODES = {154, 155, 156, 157}
RELAY_LEG_MILES = 700.0
DETOUR_SPREADS = ((0.15, 80.0), (0.3, 160.0))
MAX_DETOUR_RATIO = 1.6
DUPLICATE_OVERLAP = 0.9
OVERLAP_DISTANCE_MILES = 2.0
MAX_SNAP_MILES = 15.0
METERS_PER_MILE = 1609.344


class NoRouteFound(Exception):
    pass


class ProviderUnavailable(Exception):
    pass


class DistanceLimitExceeded(ProviderUnavailable):
    pass


def _top_road_names(lengths: Counter, limit: int = 2) -> list[str]:
    return [name for name, _ in lengths.most_common(limit)]


def _join(points: list[LatLon], seconds: list[float], more_points, more_seconds) -> None:
    if points and more_points and points[-1] == more_points[0]:
        points.extend(more_points[1:])
    else:
        if points:
            seconds.append(0.0)
        points.extend(more_points)
    seconds.extend(more_seconds)


def _build_path(points: list[LatLon], seconds: list[float]) -> RoutePath:
    if len(points) == 1:
        points, seconds = points * 2, [0.0]
    return RoutePath.from_segment_times(points, seconds)


class ValhallaRouter:
    name = "valhalla-truck"

    def __init__(self, session: requests.Session | None = None):
        self.session = session or build_session()

    def route(
        self,
        stops: list[LatLon],
        load_weight_lb: float,
        alternates: int = 0,
        headings: list[float | None] | None = None,
    ) -> list[RouteCandidate]:
        locations = [{"lat": stop.lat, "lon": stop.lon, "type": "through"} for stop in stops]
        locations[0]["type"] = locations[-1]["type"] = "break"
        for location, heading in zip(locations, headings or [], strict=False):
            if heading is not None:
                location["heading"] = round(heading)
                location["heading_tolerance"] = 45
        gross_tons = (EMPTY_TRACTOR_TRAILER_LB + load_weight_lb) / POUNDS_PER_METRIC_TON
        body = {
            "locations": locations,
            "costing": "truck",
            "costing_options": {"truck": {"weight": round(gross_tons, 2)}},
            "units": "miles",
            "alternates": alternates,
            "directions_type": "maneuvers",
        }
        try:
            response = self.session.post(settings.VALHALLA_URL, json=body, timeout=25)
            payload = response.json()
        except (requests.RequestException, ValueError) as error:
            raise ProviderUnavailable(str(error)) from error
        if response.status_code >= 400 or "trip" not in payload:
            code, message = payload.get("error_code"), payload.get("error", "")
            if code in NO_ROUTE_ERROR_CODES:
                raise NoRouteFound(message or "No route")
            if code in DISTANCE_LIMIT_ERROR_CODES or "max distance" in message.lower():
                raise DistanceLimitExceeded(message)
            raise ProviderUnavailable(message or f"HTTP {response.status_code}")
        trips = [payload["trip"]] + [item["trip"] for item in payload.get("alternates", [])]
        return [self._to_candidate(trip) for trip in trips]

    @staticmethod
    def _leg(leg: dict) -> tuple[list[LatLon], list[float], Counter]:
        points = decode_polyline(leg["shape"], 6)
        seconds = [0.0] * max(0, len(points) - 1)
        roads: Counter = Counter()
        for maneuver in leg.get("maneuvers", []):
            begin = maneuver.get("begin_shape_index", 0)
            end = min(maneuver.get("end_shape_index", 0), len(points) - 1)
            for name in maneuver.get("street_names", [])[:1]:
                roads[name] += maneuver.get("length", 0.0)
            if end <= begin:
                continue
            lengths = [haversine_miles(points[i], points[i + 1]) for i in range(begin, end)]
            total = sum(lengths)
            duration = float(maneuver.get("time", 0.0))
            for offset, length in enumerate(lengths):
                share = length / total if total > 0 else 1 / len(lengths)
                seconds[begin + offset] += duration * share
        return points, seconds, roads

    def _to_candidate(self, trip: dict) -> RouteCandidate:
        points: list[LatLon] = []
        seconds: list[float] = []
        roads: Counter = Counter()
        for leg in trip["legs"]:
            leg_points, leg_seconds, leg_roads = self._leg(leg)
            _join(points, seconds, leg_points, leg_seconds)
            roads.update(leg_roads)
        summary = trip.get("summary", {})
        return RouteCandidate(
            path=_build_path(points, seconds),
            provider=self.name,
            road_names=_top_road_names(roads),
            has_tolls=bool(summary.get("has_toll")),
            has_ferry=bool(summary.get("has_ferry")),
        )


class OsrmRouter:
    name = "osrm-car"

    def __init__(self, session: requests.Session | None = None):
        self.session = session or build_session()

    def route(
        self,
        stops: list[LatLon],
        load_weight_lb: float,
        alternates: int = 0,
        headings: list[float | None] | None = None,
    ) -> list[RouteCandidate]:
        coordinates = ";".join(f"{stop.lon:.6f},{stop.lat:.6f}" for stop in stops)
        params = {
            "alternatives": str(alternates) if alternates else "false",
            "overview": "full",
            "geometries": "polyline6",
            "annotations": "duration",
            "steps": "true",
        }
        try:
            response = self.session.get(
                f"{settings.OSRM_URL}/{coordinates}", params=params, timeout=25
            )
            payload = response.json()
        except (requests.RequestException, ValueError) as error:
            raise ProviderUnavailable(str(error)) from error
        if payload.get("code") in {"NoRoute", "NoSegment"}:
            raise NoRouteFound(payload.get("message", "No route"))
        if response.status_code >= 400 or payload.get("code") != "Ok":
            raise ProviderUnavailable(payload.get("message", f"HTTP {response.status_code}"))
        snapped_meters = max(
            (waypoint.get("distance", 0.0) for waypoint in payload.get("waypoints", [])),
            default=0.0,
        )
        if snapped_meters > MAX_SNAP_MILES * METERS_PER_MILE:
            raise NoRouteFound("A stop is too far from any road")
        return [self._to_candidate(route) for route in payload.get("routes", [])]

    def _to_candidate(self, route: dict) -> RouteCandidate:
        points = decode_polyline(route["geometry"], 6)
        durations = [
            value
            for leg in route.get("legs", [])
            for value in leg.get("annotation", {}).get("duration", [])
        ]
        if len(points) >= 2 and len(durations) == len(points) - 1:
            path = RoutePath.from_segment_times(points, durations)
        elif len(points) >= 2:
            path = RoutePath.from_total_time(points, float(route.get("duration", 0.0)))
        else:
            path = _build_path(points, [])
        roads: Counter = Counter()
        for leg in route.get("legs", []):
            for step in leg.get("steps", []):
                name = step.get("ref") or step.get("name")
                if name:
                    roads[name.split(";")[0].strip()] += step.get("distance", 0.0)
        return RouteCandidate(path=path, provider=self.name, road_names=_top_road_names(roads))


def overlap_ratio(candidate: RoutePath, reference: RoutePath, probes: int = 40) -> float:
    probe_points = as_array(sample_along(candidate.points, candidate.miles, probes))
    reference_count = max(probes * 4, int(reference.total_miles / 0.5) + 1)
    reference_points = as_array(sample_along(reference.points, reference.miles, reference_count))
    distances = nearest_distances(probe_points, reference_points)
    return float((distances <= OVERLAP_DISTANCE_MILES).mean())


def is_distinct(candidate: RouteCandidate, chosen: list[RouteCandidate]) -> bool:
    return all(
        overlap_ratio(candidate.path, existing.path) < DUPLICATE_OVERLAP
        or overlap_ratio(existing.path, candidate.path) < DUPLICATE_OVERLAP
        for existing in chosen
    )


def reaches(path: RoutePath, origin: LatLon, destination: LatLon) -> bool:
    return (
        haversine_miles(path.points[0], origin) <= MAX_SNAP_MILES
        and haversine_miles(path.points[-1], destination) <= MAX_SNAP_MILES
    )


def detour_waypoints(origin: LatLon, destination: LatLon, fastest: RoutePath) -> list[list[LatLon]]:
    straight = haversine_miles(origin, destination)
    midpoint = fastest.position_at_mile(fastest.total_miles / 2)
    bearing = initial_bearing(origin, destination)
    rings = []
    for fraction, cap in DETOUR_SPREADS:
        reach = min(cap, max(3.0, fraction * straight))
        rings.append([project(midpoint, bearing + side, reach) for side in (90, -90)])
    return rings


def combine(first: RouteCandidate, second: RouteCandidate) -> RouteCandidate:
    return RouteCandidate(
        path=first.path.then(second.path),
        provider=first.provider,
        road_names=list(dict.fromkeys(first.road_names + second.road_names))[:2],
        has_tolls=first.has_tolls or second.has_tolls,
        has_ferry=first.has_ferry or second.has_ferry,
    )


def heading_at(path: RoutePath, mile: float, window_miles: float = 0.3) -> float:
    behind = path.position_at_mile(max(0.0, mile - window_miles))
    ahead = path.position_at_mile(min(path.total_miles, mile + window_miles))
    return initial_bearing(behind, ahead)


def relay_points(path: RoutePath, leg_miles: float = RELAY_LEG_MILES) -> list[tuple[LatLon, float]]:
    legs = max(1, math.ceil(path.total_miles / leg_miles))
    miles = [path.total_miles * step / legs for step in range(legs + 1)]
    return [(path.position_at_mile(mile), heading_at(path, mile)) for mile in miles]


class RouteOptionsService:
    def __init__(self, primary=None, fallback=None, desired: int = 3):
        self.primary = primary or ValhallaRouter()
        self.fallback = fallback or OsrmRouter()
        self.desired = desired

    def find(
        self, origin: LatLon, destination: LatLon, load_weight_lb: float
    ) -> list[RouteCandidate]:
        router, candidates = self._first_available(origin, destination, load_weight_lb)
        candidates = [
            candidate for candidate in candidates if reaches(candidate.path, origin, destination)
        ]
        if not candidates:
            raise NoRouteFound("No drivable route connects these places")
        chosen: list[RouteCandidate] = []
        for candidate in candidates:
            if len(chosen) < self.desired and is_distinct(candidate, chosen):
                chosen.append(candidate)
        if len(chosen) < self.desired:
            detours = self._detours(router, origin, destination, load_weight_lb, chosen)
            chosen.extend(detours[: self.desired - len(chosen)])
        return sorted(chosen, key=lambda candidate: candidate.path.total_driving_seconds)

    def _first_available(self, origin, destination, load_weight_lb):
        found_no_route = False
        for router in (self.primary, self.fallback):
            try:
                candidates = router.route(
                    [origin, destination], load_weight_lb, alternates=self.desired - 1
                )
            except NoRouteFound:
                found_no_route = True
                continue
            except DistanceLimitExceeded:
                relayed = self._relayed(origin, destination, load_weight_lb)
                if relayed:
                    return router, relayed
                continue
            except ProviderUnavailable:
                continue
            if candidates:
                return router, candidates
        if found_no_route:
            raise NoRouteFound("No drivable route connects these places")
        raise UpstreamError("routing", "Routing is unavailable right now. Try again shortly.")

    def _relayed(self, origin, destination, load_weight_lb) -> list[RouteCandidate]:
        try:
            outlines = self.fallback.route(
                [origin, destination], load_weight_lb, alternates=self.desired - 1
            )
        except (NoRouteFound, ProviderUnavailable):
            return []

        def follow(outline: RouteCandidate) -> RouteCandidate | None:
            try:
                return self._follow(outline, load_weight_lb)
            except (NoRouteFound, ProviderUnavailable, IndexError):
                return None

        with ThreadPoolExecutor(max_workers=max(1, len(outlines))) as pool:
            return [route for route in pool.map(follow, outlines) if route is not None]

    def _follow(self, outline: RouteCandidate, load_weight_lb: float) -> RouteCandidate:
        relays = relay_points(outline.path)
        pairs = list(enumerate(zip(relays, relays[1:], strict=False)))

        def leg(item) -> RouteCandidate:
            index, ((start, start_heading), (end, end_heading)) = item
            headings = [None if index == 0 else start_heading, end_heading]
            return self.primary.route([start, end], load_weight_lb, headings=headings)[0]

        with ThreadPoolExecutor(max_workers=min(3, len(pairs))) as pool:
            legs = list(pool.map(leg, pairs))
        return reduce(combine, legs)

    def _between(self, router, start: LatLon, end: LatLon, load_weight_lb) -> RouteCandidate:
        try:
            return router.route([start, end], load_weight_lb)[0]
        except DistanceLimitExceeded:
            outline = self.fallback.route([start, end], load_weight_lb)[0]
            return self._follow(outline, load_weight_lb)

    def _detours(self, router, origin, destination, load_weight_lb, chosen):
        fastest = min(chosen, key=lambda candidate: candidate.path.total_driving_seconds)
        limit = fastest.path.total_driving_seconds * MAX_DETOUR_RATIO
        needed = self.desired - len(chosen)

        def attempt(waypoint: LatLon) -> RouteCandidate | None:
            try:
                inbound = self._between(router, origin, waypoint, load_weight_lb)
                outbound = self._between(router, waypoint, destination, load_weight_lb)
            except (NoRouteFound, ProviderUnavailable, IndexError):
                return None
            return combine(inbound, outbound)

        accepted: list[RouteCandidate] = []
        for ring in detour_waypoints(origin, destination, fastest.path):
            with ThreadPoolExecutor(max_workers=len(ring)) as pool:
                results = [result for result in pool.map(attempt, ring) if result is not None]
            for candidate in sorted(results, key=lambda c: c.path.total_driving_seconds):
                if candidate.path.total_driving_seconds <= limit and is_distinct(
                    candidate, chosen + accepted
                ):
                    accepted.append(candidate)
            if len(accepted) >= needed:
                break
        return accepted
