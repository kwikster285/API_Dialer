from django.contrib import admin
from django.urls import path, include
from dialer.views import home
from dialer.api_views import trigger_call

urlpatterns = [
    path('admin/', admin.site.urls),

    # Home page
    path('', home, name='home'),

    # Campaign Backend Endpoints
    path('campaigns/', include('campaigns.urls')),   # <-- REQUIRED

    # Your other API endpoints
    path('api/agents/<str:agent_id>/call/', trigger_call, name='trigger_call'),
]
