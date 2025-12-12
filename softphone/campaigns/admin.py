# campaigns/admin.py
from django.contrib import admin
from .models import Campaign, Contact

@admin.register(Campaign)
class CampaignAdmin(admin.ModelAdmin):
    list_display = ('id', 'created_at')

@admin.register(Contact)
class ContactAdmin(admin.ModelAdmin):
    list_display = ('id', 'campaign', 'phone', 'status')
