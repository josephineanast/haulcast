from datetime import UTC, datetime, timedelta

import pytest
from rest_framework.test import APIClient

from trips import views
from trips.planning.geometry import LatLon
from trips.services.routing import (
    DistanceLimitExceeded,
    NoRouteFound,
    OsrmRouter,
    ProviderUnavailable,
    RouteOptionsService,
    relay_points,
)
from trips.trip_planner import TripPlanner

from .fakes import FixedWeather, ScriptedRouter, candidate

CHICAGO = {"label": "Chicago, IL", "lat": 41.8781, "lon": -87.6298}
DES_MOINES = {"label": "Des Moines, IA", "lat": 41.5868, "lon": -93.625}


def departure(hours: float = 2) -> str:
    return (datetime.now(UTC) + timedelta(hours=hours)).isoformat()


def payload(**overrides) -> dict:
    body = {
        "origin": CHICAGO,
        "destination": DES_MOINES,
        "departure_at": departure(),
        "load_weight_lb": 38_000,
        "checkpoint_interval_miles": 25,
        "hours_of_service": True,
    }
    body.update(overrides)
    return body


@pytest.fixture
def planner_factory(monkeypatch):
    def install(primary=None, fallback=None, weather=None):
        weather = weather or FixedWeather()
        primary = primary or ScriptedRouter(bends=(0.0, 30.0, -30.0))
        fallback = fallback or ScriptedRouter(name="osrm-car")
        options = RouteOptionsService(primary=primary, fallback=fallback)

        class StubPlanner(TripPlanner):
            def __init__(self):
                super().__init__(route_options=options, weather=weather)

        monkeypatch.setattr(views.TripPlanView, "planner_class", StubPlanner)
        monkeypatch.setattr(views.TripHeatmapView, "planner_class", StubPlanner)
        return primary, fallback, weather

    return install


@pytest.fixture
def client():
    return APIClient()


def test_plans_three_routes_with_checkpoints_and_recommendation(client, planner_factory):
    planner_factory()
    response = client.post("/api/trips", payload(), format="json")
    assert response.status_code == 200
    body = response.json()
    assert len(body["routes"]) == 3
    assert body["recommended_key"] in {route["key"] for route in body["routes"]}
    recommended = next(r for r in body["routes"] if r["key"] == body["recommended_key"])
    assert recommended["rank"] == 1
    for route in body["routes"]:
        miles = [checkpoint["mile"] for checkpoint in route["checkpoints"]]
        assert miles[0] == 0 and miles == sorted(miles)
        assert all(b - a <= 25.01 for a, b in zip(miles, miles[1:], strict=False))
        assert route["checkpoints"][0]["risk"]["level"] == "low"
        assert len(route["geometry"]["coordinates"]) == len(route["geometry"]["elapsed_seconds"])
        assert route["geometry"]["elapsed_seconds"] == sorted(route["geometry"]["elapsed_seconds"])
    assert body["deciding_criterion"] == "shorter travel time"


def test_detours_fill_in_when_the_provider_returns_one_route(client, planner_factory):
    primary, _, _ = planner_factory(primary=ScriptedRouter(bends=(0.0,)))
    body = client.post("/api/trips", payload(), format="json").json()
    assert len(body["routes"]) == 3
    assert sum(1 for call in primary.calls if call[2] == 0) == 4
    assert {route["provider"] for route in body["routes"]} == {"valhalla-truck"}


def test_duplicate_alternatives_are_dropped(client, planner_factory):
    planner_factory(primary=ScriptedRouter(bends=(0.0, 0.0, 0.0), detours_fail=True))
    body = client.post("/api/trips", payload(), format="json").json()
    assert len(body["routes"]) == 1
    assert any("Only 1 distinct route" in notice for notice in body["notices"])


def test_falls_back_to_car_routing_when_truck_routing_is_down(client, planner_factory):
    planner_factory(
        primary=ScriptedRouter(error=ProviderUnavailable("down")),
        fallback=ScriptedRouter(name="osrm-car", bends=(0.0, 25.0, -25.0)),
    )
    body = client.post("/api/trips", payload(), format="json").json()
    assert {route["provider"] for route in body["routes"]} == {"osrm-car"}
    assert any("car profile" in notice for notice in body["notices"])


def test_long_trips_relay_truck_legs_along_each_outline(client, planner_factory):
    planner_factory(
        primary=ScriptedRouter(error=DistanceLimitExceeded("too far"), legs_work=True),
        fallback=ScriptedRouter(name="osrm-car", bends=(0.0, 25.0, -25.0)),
    )
    body = client.post("/api/trips", payload(), format="json").json()
    assert len(body["routes"]) == 3
    assert {route["provider"] for route in body["routes"]} == {"valhalla-truck"}
    assert not any("car profile" in notice for notice in body["notices"])


def test_relay_points_keep_each_leg_short():
    outline = candidate(LatLon(34.05, -118.24), LatLon(40.71, -74.0)).path
    relays = relay_points(outline, leg_miles=700)
    assert relays[0][0] == outline.points[0] and relays[-1][0] == outline.points[-1]
    assert len(relays) >= 5
    assert outline.total_miles / (len(relays) - 1) <= 700
    assert all(0 <= heading < 360 for _, heading in relays)


def test_no_route_is_a_clear_422(client, planner_factory):
    planner_factory(
        primary=ScriptedRouter(error=NoRouteFound("x")),
        fallback=ScriptedRouter(error=NoRouteFound("x")),
    )
    response = client.post("/api/trips", payload(), format="json")
    assert response.status_code == 422
    assert response.json()["code"] == "no_route"


class SnapsElsewhere(ScriptedRouter):
    def route(self, stops, load_weight_lb, alternates=0, headings=None):
        self.calls.append((tuple(stops), load_weight_lb, alternates))
        return [candidate(LatLon(38.78, -9.5), stops[-1], provider=self.name)]


def test_routes_that_start_far_from_the_origin_are_rejected(client, planner_factory):
    planner_factory(primary=SnapsElsewhere(), fallback=SnapsElsewhere(name="osrm-car"))
    response = client.post("/api/trips", payload(), format="json")
    assert response.status_code == 422
    assert response.json()["code"] == "no_route"


def test_osrm_rejects_stops_snapped_far_from_any_road():
    class Response:
        status_code = 200

        @staticmethod
        def json():
            return {
                "code": "Ok",
                "routes": [],
                "waypoints": [{"distance": 6_649_189.0}, {"distance": 24.0}],
            }

    class Session:
        def get(self, *args, **kwargs):
            return Response()

    with pytest.raises(NoRouteFound):
        OsrmRouter(session=Session()).route([LatLon(41.88, -87.63), LatLon(51.5, -0.12)], 0)


def test_both_providers_down_is_a_502(client, planner_factory):
    planner_factory(
        primary=ScriptedRouter(error=ProviderUnavailable("x")),
        fallback=ScriptedRouter(error=ProviderUnavailable("x")),
    )
    response = client.post("/api/trips", payload(), format="json")
    assert response.status_code == 502
    assert response.json()["code"] == "routing_unavailable"


def test_heavy_load_in_strong_wind_is_no_travel(client, planner_factory):
    planner_factory(weather=FixedWeather(wind=48))
    light = client.post("/api/trips", payload(load_weight_lb=20_000), format="json").json()
    heavy = client.post("/api/trips", payload(load_weight_lb=35_000), format="json").json()
    assert light["routes"][0]["checkpoints"][1]["risk"]["level"] == "severe"
    heavy_checkpoint = heavy["routes"][0]["checkpoints"][1]["risk"]
    assert heavy_checkpoint["level"] == "no_travel"
    assert heavy_checkpoint["load_adjusted"] is True
    assert any("No Travel" in notice for notice in heavy["notices"])


def test_missing_forecast_marks_miles_unknown(client, planner_factory):
    planner_factory(weather=FixedWeather(missing=True))
    body = client.post("/api/trips", payload(), format="json").json()
    route = body["routes"][0]
    assert route["checkpoints"][0]["risk"] is None
    assert route["exposure"]["unknown_miles"] == pytest.approx(route["distance_miles"], abs=0.2)
    assert any("beyond the available forecast" in notice for notice in body["notices"])


def test_overweight_load_gets_a_permit_notice(client, planner_factory):
    planner_factory()
    body = client.post("/api/trips", payload(load_weight_lb=60_000), format="json").json()
    assert any("overweight permit" in notice for notice in body["notices"])


def test_weather_is_requested_once_for_all_routes(client, planner_factory):
    _, _, weather = planner_factory()
    client.post("/api/trips", payload(checkpoint_interval_miles=10), format="json")
    assert len(weather.requests) == 1
    coordinates, start, end = weather.requests[0]
    assert end > start


@pytest.mark.parametrize(
    ("overrides", "field"),
    [
        ({"destination": CHICAGO}, "destination"),
        ({"departure_at": departure(-2)}, "departure_at"),
        ({"departure_at": departure(24 * 20)}, "departure_at"),
        ({"load_weight_lb": -1}, "load_weight_lb"),
        ({"load_weight_lb": 500_000}, "load_weight_lb"),
        ({"load_weight_lb": "heavy"}, "load_weight_lb"),
        ({"checkpoint_interval_miles": 15}, "checkpoint_interval_miles"),
        ({"origin": {"lat": 120, "lon": 0}}, "origin"),
        ({"destination": {"lat": 10}}, "destination"),
        ({"departure_at": "tomorrow"}, "departure_at"),
    ],
)
def test_rejects_invalid_requests(client, planner_factory, overrides, field):
    planner_factory()
    response = client.post("/api/trips", payload(**overrides), format="json")
    assert response.status_code == 400
    assert field in response.json()


def test_naive_departure_is_treated_as_utc(client, planner_factory):
    planner_factory()
    naive = (datetime.now(UTC) + timedelta(hours=3)).replace(tzinfo=None).isoformat()
    body = client.post("/api/trips", payload(departure_at=naive), format="json").json()
    assert body["departure_at"].endswith("Z")


def test_heatmap_covers_48_hours_for_the_planned_trip(client, planner_factory):
    planner_factory(weather=FixedWeather(wind=40))
    trip = client.post("/api/trips", payload(load_weight_lb=45_000), format="json").json()
    response = client.get(f"/api/trips/{trip['trip_id']}/heatmap")
    assert response.status_code == 200
    heatmap = response.json()
    assert heatmap["hours"] == 49
    assert len(heatmap["nodes"]) == len(heatmap["risk"]) > 0
    assert set(heatmap["risk"][0]) == {3}


def test_unknown_trip_heatmap_is_404(client, planner_factory):
    planner_factory()
    response = client.get("/api/trips/missing/heatmap")
    assert response.status_code == 404
    assert response.json()["code"] == "trip_expired"


def test_place_search_validates_and_proxies(client, monkeypatch):
    from trips.services.geocoding import Place

    class StubGeocoder:
        def search(self, query):
            return [Place("Dallas, Texas, US", 32.77, -96.79, "city")]

    monkeypatch.setattr(views.PlaceSearchView, "geocoder_class", StubGeocoder)
    assert client.get("/api/places", {"q": "a"}).status_code == 400
    results = client.get("/api/places", {"q": "Dallas"}).json()["results"]
    assert results == [{"label": "Dallas, Texas, US", "lat": 32.77, "lon": -96.79, "kind": "city"}]


def test_route_options_prefers_truck_profile_order():
    primary = ScriptedRouter(bends=(30.0, 0.0, -30.0))
    options = RouteOptionsService(primary=primary, fallback=ScriptedRouter(name="osrm-car"))
    routes = options.find(LatLon(41.88, -87.63), LatLon(41.59, -93.62), 30_000)
    durations = [route.path.total_driving_seconds for route in routes]
    assert durations == sorted(durations)
    assert primary.calls[0][2] == 2
