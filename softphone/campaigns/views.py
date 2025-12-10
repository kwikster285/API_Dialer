from django.http import JsonResponse, HttpResponseBadRequest
from django.views.decorators.http import require_POST
import json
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


@require_POST
def update_contact_status(request, campaign_id, contact_id):
    """
    POST JSON: { "status": "done|failed|voicemail|no_answer|skipped", "duration": 12, "note": "optional" }
    """
    try:
        payload = json.loads(request.body.decode('utf-8') or '{}')
    except Exception:
        return HttpResponseBadRequest('invalid json')

    status = payload.get('status')
    if status not in {"done","failed","voicemail","no_answer","skipped"}:
        return HttpResponseBadRequest('invalid status')

    try:
        contact = Contact.objects.get(pk=contact_id, campaign_id=campaign_id)
    except Contact.DoesNotExist:
        return JsonResponse({'error':'not found'}, status=404)

    contact.status = status
    if 'duration' in payload:
        contact.duration = payload['duration']  # add field if you want
    contact.save(update_fields=['status','last_updated'])
    return JsonResponse({'ok': True})
