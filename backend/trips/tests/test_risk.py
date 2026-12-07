import pytest

from trips.planning.risk import (
    Conditions,
    RiskLevel,
    assess,
    classify_rain,
    classify_snow,
    classify_wind,
    wind_level_for_load,
)

L, M, H, S, N = (
    RiskLevel.LOW,
    RiskLevel.MODERATE,
    RiskLevel.HIGH,
    RiskLevel.SEVERE,
    RiskLevel.NO_TRAVEL,
)


@pytest.mark.parametrize(
    ("mph", "expected"),
    [
        (0, L),
        (24.9, L),
        (25, M),
        (34.9, M),
        (35, H),
        (44.9, H),
        (45, S),
        (54.9, S),
        (55, N),
        (80, N),
    ],
)
def test_wind_bands(mph, expected):
    assert classify_wind(mph) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [
        (0, L),
        (0.099, L),
        (0.10, M),
        (0.249, M),
        (0.25, H),
        (0.499, H),
        (0.50, S),
        (1.00, S),
        (1.001, N),
    ],
)
def test_rain_bands(inches, expected):
    assert classify_rain(inches) == expected


@pytest.mark.parametrize(
    ("inches", "expected"),
    [(0, L), (0.49, L), (0.5, M), (0.99, M), (1.0, H), (1.99, H), (2.0, S), (3.0, S), (3.01, N)],
)
def test_snow_bands(inches, expected):
    assert classify_snow(inches) == expected


@pytest.mark.parametrize(
    ("mph", "load", "expected"),
    [
        (55, 0, N),
        (60, 1_000, N),
        (45, 30_000, S),
        (45, 30_001, N),
        (54.9, 45_000, N),
        (35, 40_000, H),
        (35, 40_001, S),
        (44.9, 80_000, S),
        (34.9, 80_000, M),
        (10, 120_000, L),
    ],
)
def test_load_rules(mph, load, expected):
    assert wind_level_for_load(mph, load) == expected


def test_worst_factor_wins_and_reports_limiting_factors():
    result = assess(Conditions(wind_mph=30, rain_in_per_hr=0.3, snow_in_per_hr=0.0), 10_000)
    assert result.level == H
    assert result.limiting_factors == ["rain"]
    assert result.factors == {"wind": M, "rain": H, "snow": L}


def test_load_adjustment_is_flagged():
    result = assess(Conditions(wind_mph=40, rain_in_per_hr=0, snow_in_per_hr=0), 42_000)
    assert result.level == S
    assert result.load_adjusted is True
    assert result.limiting_factors == ["wind"]


def test_load_rule_never_lowers_a_worse_precipitation_level():
    result = assess(Conditions(wind_mph=40, rain_in_per_hr=1.5, snow_in_per_hr=0), 42_000)
    assert result.level == N
    assert result.limiting_factors == ["rain"]


def test_low_risk_has_no_limiting_factor():
    assert (
        assess(Conditions(wind_mph=5, rain_in_per_hr=0, snow_in_per_hr=0), 0).limiting_factors == []
    )


def test_partial_data_uses_what_is_available():
    result = assess(Conditions(wind_mph=None, rain_in_per_hr=0.6, snow_in_per_hr=None), 0)
    assert result.level == S
    assert set(result.factors) == {"rain"}


def test_missing_data_is_unknown_not_low():
    assert assess(Conditions(wind_mph=None), 50_000) is None


def test_negative_readings_are_clamped():
    assert assess(Conditions(wind_mph=-3, rain_in_per_hr=-0.1, snow_in_per_hr=-1), 0).level == L
