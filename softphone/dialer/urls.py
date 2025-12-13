from django.urls import path
from . import views_amd
from . import views
from .api_transfer import api_transfer 
from .api_views import trigger_call

urlpatterns = [
    path("api/agents/<str:agent_id>/call/", trigger_call, name="trigger_call"),
    path("", views.home, name="softphone"),
    path("amd/outbound/", views_amd.create_outbound_call, name="amd_create_outbound_call"),
    path("amd/voice-xml/", views_amd.voice_xml, name="amd_voice_xml"),
    path("amd/amd-callback/", views_amd.amd_callback, name="amd_callback"),
    path("amd/connect-agent/", views_amd.connect_agent, name="amd_connect_agent"),
    
    # New URLs for Admin + Agent System
    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),
    path("agent-dashboard/", views.agent_dashboard, name="agent_dashboard"),
    path("manage-agents/", views.manage_agents, name="manage_agents"),
    path("add-agent/", views.add_agent, name="add_agent"),
    path("update-agent/<int:agent_id>/", views.update_agent, name="update_agent"),
    path("delete-agent/<int:agent_id>/", views.delete_agent, name="delete_agent"),
    
    # API endpoints for admin connection
    path("api/admin/connected/", views.admin_connected, name="admin_connected"),
    path("api/admin/disconnected/", views.admin_disconnected, name="admin_disconnected"),
    path('api/transfer-call/', views.transfer_call, name='transfer_call'),
    path('api/execute-campaign-call/', views.execute_campaign_call, name='execute_campaign_call'),
    path('laml/connect-agent/', views.connect_agent_laml, name='connect_agent_laml'),
    path("api/transfer/", api_transfer, name="api_transfer"),
]
