from django.http import JsonResponse
from django.urls import path

from . import views

urlpatterns = [
    path("", views.index),
    path("api/health", lambda request: JsonResponse({"status": "ok"})),
    path("api/cities", views.cities),
    path("api/trips", views.trips),
]
