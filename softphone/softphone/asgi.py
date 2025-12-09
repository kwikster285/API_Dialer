import os
from channels.routing import ProtocolTypeRouter, URLRouter
from django.core.asgi import get_asgi_application
from channels.auth import AuthMiddlewareStack
import dialer.routing

os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'softphone.settings')

application = ProtocolTypeRouter({
    "http": get_asgi_application(),
    "websocket": AuthMiddlewareStack(
        URLRouter(
            dialer.routing.websocket_urlpatterns
        )
    ),
})
