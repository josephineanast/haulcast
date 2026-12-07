from datetime import UTC, datetime, timedelta

import pytest

from trips.planning.checkpoints import build_checkpoints, checkpoint_miles, coverage_spans
from trips.planning.geometry import (
    LatLon,
    decode_polyline,
    haversine_miles,
    project,
    simplify_indices,
)
from trips.planning.hours_of_service import (
    BREAK_DURATION,
    HOUR,
    OFF_DUTY_DURATION,
    DrivingSchedule,
    StopKind,
)
from trips.planning.route_path import RoutePath


def straight_path(miles: float, mph: float = 50.0, points: int = 50) -> RoutePath:
    start = LatLon(30.0, -100.0)
    end = project(start, 0, miles)
    line = [
        LatLon(start.lat + (end.lat - start.lat) * i / (points - 1), start.lon)
        for i in range(points)
    ]
    return RoutePath.from_total_time(line, miles / mph * HOUR)


def test_decodes_polyline6():
    assert decode_polyline("_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI", 6) == [
        LatLon(38.5, -120.2),
        LatLon(40.7, -120.95),
        LatLon(43.252, -126.453),
    ]


def test_haversine_is_symmetric_and_sane():
    chicago, denver = LatLon(41.8781, -87.6298), LatLon(39.7392, -104.9903)
    assert haversine_miles(chicago, denver) == pytest.approx(920, rel=0.01)
    assert haversine_miles(chicago, denver) == pytest.approx(haversine_miles(denver, chicago))


@pytest.mark.parametrize(
    ("total", "interval", "expected"),
    [
        (0, 10, [0.0]),
        (4, 10, [0.0, 4]),
        (10, 10, [0.0, 10]),
        (10.3, 10, [0.0, 10.3]),
        (10.6, 10, [0.0, 10.0, 10.6]),
        (60, 25, [0.0, 25.0, 50.0, 60]),
        (100, 50, [0.0, 50.0, 100]),
    ],
)
def test_checkpoint_spacing(total, interval, expected):
    assert checkpoint_miles(total, interval) == expected


def test_checkpoint_interval_must_be_positive():
    with pytest.raises(ValueError):
        checkpoint_miles(10, 0)


def test_coverage_spans_sum_to_route_length():
    miles = checkpoint_miles(237.4, 25)
    assert sum(coverage_spans(miles)) == pytest.approx(237.4)
    assert coverage_spans([0.0]) == [0.0]


def test_short_trip_has_no_rest_stops():
    assert DrivingSchedule(7.9 * HOUR).stops == []
    assert DrivingSchedule(8 * HOUR).stops == []


def test_break_after_eight_hours_and_reset_after_eleven():
    schedule = DrivingSchedule(30 * HOUR)
    stops = [(stop.kind, stop.after_driving_seconds / HOUR) for stop in schedule.stops]
    assert stops == [
        (StopKind.BREAK, 8),
        (StopKind.OFF_DUTY, 11),
        (StopKind.BREAK, 19),
        (StopKind.OFF_DUTY, 22),
    ]
    assert schedule.total_elapsed_seconds == 30 * HOUR + 2 * BREAK_DURATION + 2 * OFF_DUTY_DURATION


def test_stop_exactly_at_destination_is_not_scheduled():
    schedule = DrivingSchedule(11 * HOUR)
    assert [stop.kind for stop in schedule.stops] == [StopKind.BREAK]
    assert schedule.total_elapsed_seconds == 11 * HOUR + BREAK_DURATION


def test_hours_of_service_can_be_disabled():
    schedule = DrivingSchedule(40 * HOUR, enforce_hours_of_service=False)
    assert schedule.stops == []
    assert schedule.total_elapsed_seconds == 40 * HOUR


def test_arrival_at_a_stop_is_before_the_rest():
    schedule = DrivingSchedule(20 * HOUR)
    assert schedule.elapsed_at(8 * HOUR) == 8 * HOUR
    assert schedule.elapsed_at(8 * HOUR + 1) == 8 * HOUR + 1 + BREAK_DURATION


def test_checkpoint_etas_include_rest_time():
    path = straight_path(600, mph=50)
    departure = datetime(2026, 12, 8, 6, tzinfo=UTC)
    schedule = DrivingSchedule(path.total_driving_seconds)
    checkpoints = build_checkpoints(path, schedule, departure, 50)
    by_mile = {round(c.mile): c for c in checkpoints}
    assert by_mile[0].eta == departure
    assert by_mile[400].eta == departure + timedelta(hours=8)
    assert by_mile[450].eta == departure + timedelta(hours=9.5)
    assert by_mile[600].eta == departure + timedelta(hours=12 + 0.5 + 10)
    assert checkpoints[-1].mile == pytest.approx(600, abs=0.5)


def test_route_path_rejects_mismatched_segments():
    with pytest.raises(ValueError):
        RoutePath.from_segment_times([LatLon(0, 0), LatLon(0, 1)], [])
    with pytest.raises(ValueError):
        RoutePath.from_segment_times([LatLon(0, 0)], [])


def test_route_path_interpolates_both_ways():
    path = straight_path(100, mph=50)
    assert path.driving_seconds_at_mile(50) == pytest.approx(HOUR, rel=1e-3)
    assert path.mile_at_driving_seconds(HOUR) == pytest.approx(50, rel=1e-3)
    assert path.driving_seconds_at_mile(-5) == 0
    assert path.driving_seconds_at_mile(500) == pytest.approx(2 * HOUR)


def test_joining_legs_trims_the_dead_end_spur():
    a, b, c, spur, d = (
        LatLon(0, 0),
        LatLon(0, 0.1),
        LatLon(0, 0.2),
        LatLon(0.05, 0.2),
        LatLon(0, 0.3),
    )
    inbound = RoutePath.from_segment_times([a, b, c, spur], [60, 60, 30])
    outbound = RoutePath.from_segment_times([spur, c, d], [30, 60])
    joined = inbound.then(outbound)
    assert joined.points == [a, b, c, d]
    assert joined.total_driving_seconds == 180


def test_joining_disconnected_legs_keeps_both_ends():
    inbound = RoutePath.from_segment_times([LatLon(0, 0), LatLon(0, 0.1)], [60])
    outbound = RoutePath.from_segment_times([LatLon(0, 0.2), LatLon(0, 0.3)], [60])
    joined = inbound.then(outbound)
    assert len(joined.points) == 4
    assert joined.total_driving_seconds == 120


def test_simplify_keeps_endpoints_and_corners():
    points = [LatLon(0, 0), LatLon(0, 0.5), LatLon(0, 1), LatLon(1, 1)]
    assert simplify_indices(points, 0.5) == [0, 2, 3]
    assert simplify_indices(points[:2], 0.5) == [0, 1]
