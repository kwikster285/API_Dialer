from django.urls import path
from . import consumers

websocket_urlpatterns = [
    path("ws/agents/", consumers.AgentsConsumer.as_asgi()),
    path("ws/call-control/<str:agent_id>/", consumers.CallControlConsumer.as_asgi()),
]
