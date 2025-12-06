from django.urls import path
from .views import softphone

urlpatterns = [
    path("", softphone, name="softphone"),
]   