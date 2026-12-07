import pytest

from trips.planning.corridor import build_corridor_grid
from trips.planning.forecast import HourlyForecast, choose_snap_step, snap
from trips.planning.geometry import LatLon, haversine_miles
from trips.planning.recommendation import (
    RankedRoute,
    deciding_criterion,
    measure_exposure,
    rank_routes,
)
from trips.planning.risk import RiskAssessment, RiskLevel
from trips.planning.route_path import RoutePath

START = 1_800_000_000


def forecast(wind, rain, snow=None) -> HourlyForecast:
    hours = len(wind)
    return HourlyForecast(
        start_epoch=START,
        wind_mph=wind,
        gust_mph=[None] * hours,
        rain_in_per_hr=rain,
        snow_in_per_hr=snow or [0.0] * hours,
        weather_code=[0] * hours,
    )


def test_wind_is_interpolated_between_hours():
    series = forecast([10.0, 30.0, 50.0], [0.0, 0.0, 0.0])
    assert series.at(START + 1800).wind_mph == pytest.approx(20.0)
    assert series.at(START + 3600).wind_mph == pytest.approx(30.0)


def test_precipitation_uses_the_hour_that_contains_the_arrival():
    series = forecast([0.0, 0.0, 0.0], [0.0, 0.3, 0.05])
    assert series.at(START + 60).rain_in_per_hr == 0.3
    assert series.at(START + 3600).rain_in_per_hr == 0.3
    assert series.at(START + 3601).rain_in_per_hr == 0.05


def test_outside_the_forecast_window_is_unknown():
    series = forecast([0.0, 0.0], [0.0, 0.0])
    assert series.at(START - 1) is None
    assert series.at(START + 3601) is None
    assert forecast([], []).at(START) is None


def test_missing_neighbour_hour_falls_back_to_the_known_one():
    series = forecast([12.0, None], [0.0, None])
    conditions = series.at(START + 1800)
    assert conditions.wind_mph == 12.0
    assert conditions.rain_in_per_hr is None


def test_snap_step_grows_until_within_budget():
    coordinates = [(30 + i * 0.07, -100.0) for i in range(100)]
    assert choose_snap_step(coordinates, 200, (0.05, 0.1, 0.5)) == 0.05
    assert choose_snap_step(coordinates, 50, (0.05, 0.1, 0.5)) == 0.5
    assert snap(30.04, -99.97, 0.05) == (30.05, -99.95)


def risk(level: RiskLevel) -> RiskAssessment:
    return RiskAssessment(level, {"wind": level}, False)


def test_exposure_is_distance_weighted_and_counts_unknown_separately():
    exposure = measure_exposure(
        [risk(RiskLevel.LOW), risk(RiskLevel.SEVERE), None, risk(RiskLevel.HIGH)],
        [5.0, 10.0, 10.0, 5.0],
    )
    assert exposure.miles(RiskLevel.SEVERE) == 10.0
    assert exposure.miles(RiskLevel.HIGH) == 5.0
    assert exposure.unknown_miles == 10.0
    assert exposure.average_score == pytest.approx((0 * 5 + 3 * 10 + 2 * 5) / 20)
    assert exposure.peak_level == RiskLevel.SEVERE


def test_single_point_route_still_has_an_average():
    exposure = measure_exposure([risk(RiskLevel.MODERATE)], [0.0])
    assert exposure.average_score == 1.0


def test_entirely_unknown_route():
    exposure = measure_exposure([None, None], [5.0, 5.0])
    assert exposure.average_score is None
    assert exposure.peak_level is None


def route(
    key, severe=0.0, high=0.0, moderate=0.0, low=100.0, hours=10.0, no_travel=0.0, unknown=0.0
):
    levels = [
        (RiskLevel.NO_TRAVEL, no_travel),
        (RiskLevel.SEVERE, severe),
        (RiskLevel.HIGH, high),
        (RiskLevel.MODERATE, moderate),
        (RiskLevel.LOW, low),
    ]
    assessments = [risk(level) for level, miles in levels if miles] + [None] * bool(unknown)
    spans = [miles for _, miles in levels if miles] + [unknown] * bool(unknown)
    return RankedRoute(key, measure_exposure(assessments, spans), hours * 3600)


def test_fewest_severe_miles_beats_speed():
    ranked = rank_routes([route("fast", severe=20, hours=8), route("safe", high=50, hours=12)])
    assert [r.key for r in ranked] == ["safe", "fast"]
    assert deciding_criterion(*ranked) == "fewer severe miles"


def test_no_travel_outranks_everything():
    ranked = rank_routes([route("blocked", no_travel=1, hours=5), route("severe", severe=80)])
    assert ranked[0].key == "severe"
    assert deciding_criterion(*ranked) == "fewer no-travel miles"


def test_high_miles_break_a_severe_tie():
    ranked = rank_routes([route("a", severe=5, high=30), route("b", severe=5, high=10)])
    assert ranked[0].key == "b"
    assert deciding_criterion(*ranked) == "fewer high-risk miles"


def test_average_risk_breaks_a_high_tie():
    ranked = rank_routes(
        [route("a", moderate=80, low=20, hours=9), route("b", moderate=10, low=90, hours=11)]
    )
    assert ranked[0].key == "b"
    assert deciding_criterion(*ranked) == "lower average risk"


def test_travel_time_is_the_last_tie_breaker():
    ranked = rank_routes([route("slow", hours=12), route("quick", hours=9)])
    assert ranked[0].key == "quick"
    assert deciding_criterion(*ranked) == "shorter travel time"


def test_rounding_noise_does_not_flip_the_order():
    ranked = rank_routes([route("a", severe=10.01, hours=9), route("b", severe=10.03, hours=10)])
    assert ranked[0].key == "a"
    assert deciding_criterion(*ranked) == "shorter travel time"


def test_identical_routes_have_no_deciding_criterion():
    assert deciding_criterion(route("a"), route("b")) is None


def test_corridor_grid_hugs_the_route_and_respects_the_budget():
    line = [LatLon(35.0, -110.0 + i * 0.1) for i in range(101)]
    path = RoutePath.from_total_time(line, 36_000)
    grid = build_corridor_grid([path], radius_miles=30, max_nodes=240)
    assert 0 < len(grid.nodes) <= 240
    assert all(
        min(haversine_miles(node, point) for point in line[::5])
        <= 30 + grid.step_degrees * 69 * 0.75 + 20
        for node in grid.nodes
    )


def test_corridor_grid_for_a_continental_trip_stays_small():
    line = [LatLon(34.0 + i * 0.05, -118.0 + i * 0.4) for i in range(101)]
    path = RoutePath.from_total_time(line, 40 * 3600)
    grid = build_corridor_grid([path], max_nodes=240)
    assert 0 < len(grid.nodes) <= 240
