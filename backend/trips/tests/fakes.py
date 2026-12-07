from trips.planning.forecast import HourlyForecast
from trips.planning.geometry import LatLon, project
from trips.planning.route_path import RouteCandidate, RoutePath
from trips.services.routing import NoRouteFound


def corridor(
    origin: LatLon, destination: LatLon, bend_miles: float, points: int = 60
) -> list[LatLon]:
    line = []
    for i in range(points):
        fraction = i / (points - 1)
        lat = origin.lat + (destination.lat - origin.lat) * fraction
        lon = origin.lon + (destination.lon - origin.lon) * fraction
        offset = bend_miles * 4 * fraction * (1 - fraction)
        line.append(project(LatLon(lat, lon), 0, offset) if offset else LatLon(lat, lon))
    return line


def candidate(origin, destination, bend_miles=0.0, mph=55.0, provider="valhalla-truck"):
    points = corridor(origin, destination, bend_miles)
    path = RoutePath.from_total_time(points, 1.0)
    path = RoutePath.from_total_time(points, path.total_miles / mph * 3600)
    return RouteCandidate(path=path, provider=provider, road_names=["I-80"])


class ScriptedRouter:
    def __init__(
        self, name="valhalla-truck", bends=(0.0,), error=None, detours_fail=False, legs_work=False
    ):
        self.name = name
        self.bends = bends
        self.error = error
        self.detours_fail = detours_fail
        self.legs_work = legs_work
        self.calls = []

    def route(self, stops, load_weight_lb, alternates=0, headings=None):
        self.calls.append((tuple(stops), load_weight_lb, alternates))
        if self.error and (alternates or not self.legs_work):
            raise self.error
        origin, destination = stops[0], stops[-1]
        if alternates:
            return [candidate(origin, destination, bend, provider=self.name) for bend in self.bends]
        if self.detours_fail:
            raise NoRouteFound("no detour")
        return [candidate(origin, destination, provider=self.name)]


class FixedWeather:
    def __init__(self, wind=10.0, rain=0.0, snow=0.0, hours=400, missing=False):
        self.wind, self.rain, self.snow, self.hours, self.missing = wind, rain, snow, hours, missing
        self.requests = []

    def hourly(self, coordinates, start, end):
        self.requests.append((list(coordinates), start, end))
        if self.missing:
            return {}
        begin = int(start.replace(minute=0, second=0, microsecond=0).timestamp())
        series = HourlyForecast(
            start_epoch=begin,
            wind_mph=[self.wind] * self.hours,
            gust_mph=[self.wind * 1.3] * self.hours,
            rain_in_per_hr=[self.rain] * self.hours,
            snow_in_per_hr=[self.snow] * self.hours,
            weather_code=[3] * self.hours,
        )
        return {coordinate: series for coordinate in coordinates}
