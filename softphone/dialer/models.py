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


# ✅ PATCH 3: Agent State Model for tracking availability
class AgentState(models.Model):
    """Tracks real-time agent availability for campaign transfers"""
    agent = models.OneToOneField(User, on_delete=models.CASCADE, related_name='agent_state')
    busy = models.BooleanField(default=False)
    current_call_id = models.CharField(max_length=255, null=True, blank=True)
    last_call_ended = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        status = "Busy" if self.busy else "Free"
        return f"{self.agent.username} - {status}"

    class Meta:
        verbose_name = "Agent State"
        verbose_name_plural = "Agent States"


# ✅ PATCH 3: Transfer Queue Model for queuing transfers when agent is busy
class TransferQueue(models.Model):
    """Queue for transferred calls when agent is busy"""
    agent_state = models.ForeignKey(AgentState, on_delete=models.CASCADE, related_name='queued_transfers')
    call_id = models.CharField(max_length=255)
    from_number = models.CharField(max_length=50)
    queued_at = models.DateTimeField(auto_now_add=True)
    status = models.CharField(max_length=20, choices=[
        ('queued', 'Queued'),
        ('transferred', 'Transferred'),
        ('expired', 'Expired')
    ], default='queued')
    processed_at = models.DateTimeField(null=True, blank=True)

    def __str__(self):
        return f"Transfer to {self.agent_state.agent.username} from {self.from_number} - {self.status}"

    class Meta:
        verbose_name = "Transfer Queue"
        verbose_name_plural = "Transfer Queues"
        ordering = ['queued_at']
