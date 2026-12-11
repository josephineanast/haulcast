import logging
from dataclasses import dataclass

import requests
from django.conf import settings
from django.core.cache import cache

from .http import UpstreamError, build_session

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Place:
    label: str
    lat: float
    lon: float
    kind: str = ""


def _label(properties: dict) -> str:
    name = properties.get("name") or properties.get("street") or ""
    if properties.get("housenumber") and properties.get("street"):
        name = f"{properties['housenumber']} {properties['street']}"
    parts = [name, properties.get("city"), properties.get("state"), properties.get("countrycode")]
    seen: list[str] = []
    for part in parts:
        if part and part not in seen:
            seen.append(part)
    return ", ".join(seen)


class PhotonGeocoder:
    def __init__(self, session: requests.Session | None = None):
        self.session = session or build_session()

    def search(self, query: str, limit: int = 6) -> list[Place]:
        normalized = " ".join(query.split())
        cache_key = f"photon:{normalized.lower()}:{limit}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached
        try:
            response = self.session.get(
                settings.PHOTON_URL,
                params={"q": normalized, "limit": limit + 4, "lang": "en"},
                timeout=8,
            )
            response.raise_for_status()
            features = response.json().get("features", [])
        except (requests.RequestException, ValueError) as error:
            raise UpstreamError("geocoding", "Place search is unavailable right now") from error
        places: list[Place] = []
        labels: set[str] = set()
        for feature in features:
            lon, lat = feature["geometry"]["coordinates"][:2]
            properties = feature.get("properties", {})
            label = _label(properties)
            if not label or label in labels:
                continue
            labels.add(label)
            places.append(Place(label, lat, lon, properties.get("type", "")))
        places = places[:limit]
        cache.set(cache_key, places, 60 * 60 * 24)
        return places


def _meteo_label(result: dict) -> str:
    country = (result.get("country_code") or "").upper()
    parts = [result.get("name"), result.get("admin1"), country]
    seen: list[str] = []
    for part in parts:
        if part and part not in seen:
            seen.append(part)
    return ", ".join(seen)


def _meteo_kind(feature_code: str) -> str:
    if feature_code.startswith("PPL"):
        return "city"
    if feature_code.startswith("ADM"):
        return "state"
    return ""


class OpenMeteoGeocoder:
    def __init__(self, session: requests.Session | None = None):
        self.session = session or build_session()

    def search(self, query: str, limit: int = 6) -> list[Place]:
        normalized = " ".join(query.split())
        cache_key = f"openmeteo:{normalized.lower()}:{limit}"
        cached = cache.get(cache_key)
        if cached is not None:
            return cached
        try:
            response = self.session.get(
                settings.OPEN_METEO_GEOCODING_URL,
                params={"name": normalized, "count": limit + 4, "language": "en", "format": "json"},
                timeout=8,
            )
            response.raise_for_status()
            results = response.json().get("results") or []
        except (requests.RequestException, ValueError) as error:
            raise UpstreamError("geocoding", "Place search is unavailable right now") from error
        places: list[Place] = []
        labels: set[str] = set()
        for result in results:
            try:
                lat = float(result["latitude"])
                lon = float(result["longitude"])
            except (KeyError, TypeError, ValueError):
                continue
            label = _meteo_label(result)
            if not label or label in labels:
                continue
            labels.add(label)
            places.append(Place(label, lat, lon, _meteo_kind(result.get("feature_code") or "")))
        places = places[:limit]
        cache.set(cache_key, places, 60 * 60 * 24)
        return places


class Geocoder:
    def __init__(self, session: requests.Session | None = None, primary=None, fallback=None):
        if primary is None or fallback is None:
            session = session or build_session()
        self.primary = primary or PhotonGeocoder(session)
        self.fallback = fallback or OpenMeteoGeocoder(session)

    def search(self, query: str, limit: int = 6) -> list[Place]:
        try:
            return self.primary.search(query, limit)
        except UpstreamError as error:
            logger.warning("Photon place search failed; trying Open-Meteo: %s", error)
            return self.fallback.search(query, limit)
