from dataclasses import asdict

from rest_framework import status
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from .presenters import present_heatmap, present_trip
from .serializers import PlaceQuerySerializer, TripRequestSerializer
from .services.geocoding import PhotonGeocoder
from .services.http import UpstreamError
from .services.routing import NoRouteFound
from .trip_planner import TripNotFound, TripPlanner


class PlanningThrottle(AnonRateThrottle):
    scope = "planning"


def upstream_failure(error: UpstreamError) -> Response:
    return Response(
        {"detail": error.message, "code": f"{error.service}_unavailable"},
        status=status.HTTP_502_BAD_GATEWAY,
    )


class HealthView(APIView):
    def get(self, request):
        return Response({"status": "ok"})


class PlaceSearchView(APIView):
    geocoder_class = PhotonGeocoder

    def get(self, request):
        query = PlaceQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        try:
            places = self.geocoder_class().search(query.validated_data["q"])
        except UpstreamError as error:
            return upstream_failure(error)
        return Response({"results": [asdict(place) for place in places]})


class TripPlanView(APIView):
    planner_class = TripPlanner
    throttle_classes = [PlanningThrottle]

    def post(self, request):
        serializer = TripRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            plan = self.planner_class().plan(serializer.to_trip_request())
        except NoRouteFound:
            return Response(
                {
                    "detail": "No drivable route connects these places.",
                    "code": "no_route",
                },
                status=status.HTTP_422_UNPROCESSABLE_ENTITY,
            )
        except UpstreamError as error:
            return upstream_failure(error)
        return Response(present_trip(plan))


class TripHeatmapView(APIView):
    planner_class = TripPlanner

    def get(self, request, trip_id: str):
        try:
            heatmap = self.planner_class().corridor_heatmap(trip_id)
        except TripNotFound:
            return Response(
                {"detail": "This trip has expired. Plan it again.", "code": "trip_expired"},
                status=status.HTTP_404_NOT_FOUND,
            )
        except UpstreamError as error:
            return upstream_failure(error)
        return Response(present_heatmap(heatmap))
