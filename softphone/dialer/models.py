# dialer/models.py  (or campaigns/models.py)
from django.db import models
from django.contrib.auth.models import User

class AgentProfile(models.Model):
    user = models.OneToOneField(User, on_delete=models.CASCADE, related_name='agent_profile')
    is_agent = models.BooleanField(default=True)
    sip_username = models.CharField(max_length=100)
    sip_password = models.CharField(max_length=100)
    sip_domain = models.CharField(max_length=200)
    extension = models.CharField(max_length=20)
    status = models.CharField(max_length=10, choices=[
        ('active', 'Active'),
        ('inactive', 'Inactive')
    ], default='active')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.user.username} ({self.extension})"

    class Meta:
        verbose_name = "Agent Profile"
        verbose_name_plural = "Agent Profiles"
