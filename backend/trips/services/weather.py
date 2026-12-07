from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta

import requests
from django.conf import settings
from django.core.cache import cache

from ..planning.forecast import HourlyForecast
from .http import UpstreamError, build_session

HOURLY_FIELDS = ("wind_speed_10m", "wind_gusts_10m", "rain", "showers", "snowfall", "weather_code")
BATCH_SIZE = 100
CACHE_SECONDS = 30 * 60
FORECAST_DAYS = 16

Coordinate = tuple[float, float]


def floor_hour(moment: datetime) -> datetime:
    return moment.astimezone(UTC).replace(minute=0, second=0, microsecond=0)


def ceil_hour(moment: datetime) -> datetime:
    floored = floor_hour(moment)
    return floored if floored == moment.astimezone(UTC) else floored + timedelta(hours=1)


def _sum(first: float | None, second: float | None) -> float | None:
    if first is None and second is None:
        return None
    return (first or 0.0) + (second or 0.0)


def _parse(entry: dict) -> HourlyForecast:
    hourly = entry.get("hourly") or {}
    times = hourly.get("time") or []
    count = len(times)

    def column(name: str) -> list:
        values = hourly.get(name) or []
        return list(values) + [None] * (count - len(values))

    rain, showers = column("rain"), column("showers")
    return HourlyForecast(
        start_epoch=int(times[0]) if times else 0,
        wind_mph=column("wind_speed_10m"),
        gust_mph=column("wind_gusts_10m"),
        rain_in_per_hr=[_sum(a, b) for a, b in zip(rain, showers, strict=True)],
        snow_in_per_hr=column("snowfall"),
        weather_code=column("weather_code"),
    )


class OpenMeteoClient:
    def __init__(self, session: requests.Session | None = None):
        self.session = session or build_session()

    def hourly(
        self, coordinates: list[Coordinate], start: datetime, end: datetime
    ) -> dict[Coordinate, HourlyForecast]:
        horizon = floor_hour(datetime.now(UTC)) + timedelta(days=FORECAST_DAYS) - timedelta(hours=1)
        first_hour, last_hour = floor_hour(start), min(ceil_hour(end), horizon)
        if not coordinates or first_hour > last_hour:
            return {}
        window = f"{first_hour:%Y-%m-%dT%H:%M}:{last_hour:%Y-%m-%dT%H:%M}"
        unique = list(dict.fromkeys(coordinates))
        found: dict[Coordinate, HourlyForecast] = {}
        missing: list[Coordinate] = []
        cached = cache.get_many([self._key(coordinate, window) for coordinate in unique])
        for coordinate in unique:
            forecast = cached.get(self._key(coordinate, window))
            if forecast is None:
                missing.append(coordinate)
            else:
                found[coordinate] = forecast
        batches = [missing[i : i + BATCH_SIZE] for i in range(0, len(missing), BATCH_SIZE)]
        with ThreadPoolExecutor(max_workers=4) as pool:
            for batch, forecasts in zip(
                batches,
                pool.map(lambda batch: self._fetch(batch, first_hour, last_hour), batches),
                strict=True,
            ):
                fresh = dict(zip(batch, forecasts, strict=True))
                found.update(fresh)
                cache.set_many(
                    {self._key(coordinate, window): value for coordinate, value in fresh.items()},
                    CACHE_SECONDS,
                )
        return found

    @staticmethod
    def _key(coordinate: Coordinate, window: str) -> str:
        return f"openmeteo:{coordinate[0]:.4f}:{coordinate[1]:.4f}:{window}"

    def _fetch(
        self, batch: list[Coordinate], first_hour: datetime, last_hour: datetime
    ) -> list[HourlyForecast]:
        params = {
            "latitude": ",".join(f"{lat:.4f}" for lat, _ in batch),
            "longitude": ",".join(f"{lon:.4f}" for _, lon in batch),
            "hourly": ",".join(HOURLY_FIELDS),
            "wind_speed_unit": "mph",
            "precipitation_unit": "inch",
            "timeformat": "unixtime",
            "timezone": "GMT",
            "start_hour": f"{first_hour:%Y-%m-%dT%H:%M}",
            "end_hour": f"{last_hour:%Y-%m-%dT%H:%M}",
        }
        try:
            response = self.session.get(settings.OPEN_METEO_URL, params=params, timeout=20)
            payload = response.json()
        except (requests.RequestException, ValueError) as error:
            raise UpstreamError("weather", "Weather forecasts are unavailable right now") from error
        if response.status_code >= 400:
            reason = payload.get("reason", "") if isinstance(payload, dict) else ""
            raise UpstreamError("weather", reason or "Weather forecasts are unavailable right now")
        entries = payload if isinstance(payload, list) else [payload]
        if len(entries) != len(batch):
            raise UpstreamError("weather", "Weather provider returned an incomplete forecast")
        return [_parse(entry) for entry in entries]
