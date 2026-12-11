import pytest

from trips.services.geocoding import Geocoder, OpenMeteoGeocoder, Place
from trips.services.http import UpstreamError


class Down:
    def search(self, query, limit=6):
        raise UpstreamError("geocoding", "Place search is unavailable right now")


class Recording:
    def __init__(self, places):
        self.places = places
        self.queries: list[str] = []

    def search(self, query, limit=6):
        self.queries.append(query)
        return self.places


DENVER = {
    "name": "Denver",
    "latitude": 39.73915,
    "longitude": -104.9847,
    "feature_code": "PPLA",
    "country_code": "US",
    "admin1": "Colorado",
}


class Response:
    def __init__(self, payload, status=200):
        self.payload = payload
        self.status = status

    def raise_for_status(self):
        if self.status >= 400:
            raise RuntimeError("http error")

    def json(self):
        return self.payload


class Session:
    def __init__(self, payload):
        self.payload = payload
        self.params = None

    def get(self, url, params=None, timeout=None):
        self.params = params
        return Response(self.payload)


def test_photon_results_are_used_when_it_responds():
    photon = Recording([Place("Denver, Colorado, US", 39.74, -104.98, "city")])
    meteo = Recording([Place("should not be used", 0, 0)])
    places = Geocoder(primary=photon, fallback=meteo).search("denver")
    assert places == [Place("Denver, Colorado, US", 39.74, -104.98, "city")]
    assert meteo.queries == []


def test_open_meteo_is_used_when_photon_fails():
    meteo = Recording([Place("Denver, Colorado, US", 39.74, -104.98, "city")])
    places = Geocoder(primary=Down(), fallback=meteo).search("denver")
    assert places[0].label == "Denver, Colorado, US"
    assert meteo.queries == ["denver"]


def test_both_geocoders_down_raises():
    with pytest.raises(UpstreamError):
        Geocoder(primary=Down(), fallback=Down()).search("denver")


def test_open_meteo_maps_a_city_result():
    session = Session({"results": [DENVER, {"name": "Nope"}]})
    places = OpenMeteoGeocoder(session=session).search("denver", limit=6)
    assert places == [Place("Denver, Colorado, US", 39.73915, -104.9847, "city")]
    assert session.params["name"] == "denver"
    assert session.params["language"] == "en"
