from django.http import JsonResponse
from .models import Campaign, Contact

def upload_campaign(request):
    return JsonResponse({"status": "upload-ok"})

def start_campaign(request, campaign_id):
    return JsonResponse({"status": "campaign-started"})
def fetch_next_contact(request, campaign_id):
    contact = Contact.objects.filter(
        campaign_id=campaign_id,
        status="pending"
    ).first()

    if not contact:
        return JsonResponse({"done": True})

    return JsonResponse({
        "done": False,
        "contact_id": contact.id,
        "phone": contact.phone
    })

def update_contact_status(request, campaign_id, contact_id):
    status = request.GET.get("status", "completed")

    try:
        contact = Contact.objects.get(id=contact_id, campaign_id=campaign_id)
        contact.status = status
        contact.save()

        return JsonResponse({"success": True})

    except Contact.DoesNotExist:
        return JsonResponse({"error": "Contact not found"}, status=404)
