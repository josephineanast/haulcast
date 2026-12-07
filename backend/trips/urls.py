from django.urls import path

from .views import HealthView, PlaceSearchView, TripHeatmapView, TripPlanView

urlpatterns = [
    path("health", HealthView.as_view(), name="health"),
    path("places", PlaceSearchView.as_view(), name="place-search"),
    path("trips", TripPlanView.as_view(), name="trip-plan"),
    path("trips/<str:trip_id>/heatmap", TripHeatmapView.as_view(), name="trip-heatmap"),
]
