from django.contrib import admin
from django.urls import path, include

urlpatterns = [
    path('admin/', admin.site.urls),

    # Dialer app (softphone UI, login, agents, AMD, etc.)
    # This includes '', 'login/', 'agent-dashboard/', api/admin/*, etc.
    path('', include('dialer.urls')),

    # Campaign Backend Endpoints
    path('campaigns/', include('campaigns.urls')),   # <-- REQUIRED
]
