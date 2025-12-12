from django.db import models

class Campaign(models.Model):
    created_at = models.DateTimeField(auto_now_add=True)

class Contact(models.Model):
    campaign = models.ForeignKey(Campaign, on_delete=models.CASCADE)
    phone = models.CharField(max_length=20)
    status = models.CharField(max_length=20, default="pending")  # pending/completed/failed
