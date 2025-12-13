from django.urls import path
from . import views

urlpatterns = [
    path("upload/", views.upload_campaign, name="upload_campaign"),
    path("<int:campaign_id>/start/", views.start_campaign, name="start_campaign"),
    path("<int:campaign_id>/next/", views.fetch_next_contact, name="fetch_next_contact"),
    path(
        "<int:campaign_id>/contacts/<int:contact_id>/status/",
        views.update_contact_status,
        name="update_contact_status",
    ),
    # ✅ PATCH 3: Transfer APIs
    path("api/request-transfer/", views.request_transfer, name="request_transfer"),
    path("api/agent-free/", views.agent_free, name="agent_free"),
]
