from datetime import UTC, datetime, timedelta

from rest_framework import serializers

from .planning.checkpoints import CHECKPOINT_INTERVALS_MILES
from .planning.geometry import LatLon, haversine_miles
from .services.geocoding import Place
from .trip_planner import TripRequest

MIN_TRIP_MILES = 0.5
DEPARTURE_GRACE = timedelta(minutes=15)
DEPARTURE_HORIZON = timedelta(days=14)
MAX_LOAD_LB = 120_000


class PlaceSerializer(serializers.Serializer):
    label = serializers.CharField(max_length=200, required=False, allow_blank=True, default="")
    lat = serializers.FloatField(min_value=-90, max_value=90)
    lon = serializers.FloatField(min_value=-180, max_value=180)

    def to_place(self, data: dict) -> Place:
        label = data["label"].strip() or f"{data['lat']:.4f}, {data['lon']:.4f}"
        return Place(label=label, lat=data["lat"], lon=data["lon"])


class TripRequestSerializer(serializers.Serializer):
    origin = PlaceSerializer()
    destination = PlaceSerializer()
    departure_at = serializers.DateTimeField()
    load_weight_lb = serializers.FloatField(min_value=0, max_value=MAX_LOAD_LB)
    checkpoint_interval_miles = serializers.ChoiceField(choices=CHECKPOINT_INTERVALS_MILES)
    hours_of_service = serializers.BooleanField(default=True)

    def validate_departure_at(self, value: datetime) -> datetime:
        moment = value if value.tzinfo else value.replace(tzinfo=UTC)
        now = datetime.now(UTC)
        if moment < now - DEPARTURE_GRACE:
            raise serializers.ValidationError("Departure time is in the past.")
        if moment > now + DEPARTURE_HORIZON:
            raise serializers.ValidationError(
                "Forecasts only reach about two weeks ahead. Pick a departure within 14 days."
            )
        return moment.astimezone(UTC)

    def validate(self, attrs: dict) -> dict:
        origin, destination = attrs["origin"], attrs["destination"]
        separation = haversine_miles(
            LatLon(origin["lat"], origin["lon"]), LatLon(destination["lat"], destination["lon"])
        )
        if separation < MIN_TRIP_MILES:
            raise serializers.ValidationError(
                {"destination": "Origin and destination are the same place."}
            )
        return attrs

    def to_trip_request(self) -> TripRequest:
        data = self.validated_data
        places = PlaceSerializer()
        return TripRequest(
            origin=places.to_place(data["origin"]),
            destination=places.to_place(data["destination"]),
            departure_at=data["departure_at"],
            load_weight_lb=data["load_weight_lb"],
            checkpoint_interval_miles=int(data["checkpoint_interval_miles"]),
            hours_of_service=data["hours_of_service"],
        )


class PlaceQuerySerializer(serializers.Serializer):
    q = serializers.CharField(min_length=2, max_length=120, trim_whitespace=True)
