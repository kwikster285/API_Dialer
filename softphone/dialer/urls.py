from django.urls import path
from .views import softphone
from .api_views import trigger_call

urlpatterns = [
    path("api/agents/<str:agent_id>/call/", trigger_call, name="trigger_call"),
    path("", softphone, name="softphone"),
    
]   