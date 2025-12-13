from django.http import JsonResponse, HttpResponseBadRequest
# Trigger Reload for HTML Updates
from django.views.decorators.http import require_POST
from django.views.decorators.csrf import csrf_exempt
from django.utils import timezone
from django.contrib.auth.models import User
import json
from .models import Campaign, Contact
from dialer.models import AgentState, TransferQueue
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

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


# ✅ PATCH 3: Request Transfer API (with queue support)
@csrf_exempt
@require_POST
def request_transfer(request):
    """
    Admin requests transfer to agent.
    If agent is busy, queue the transfer.
    If agent is free, send transfer immediately via WebSocket.
    """
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    agent_username = data.get('agent')
    call_id = data.get('call_id')
    from_number = data.get('from')

    if not agent_username:
        return JsonResponse({"error": "Agent username required"}, status=400)

    try:
        agent_user = User.objects.get(username=agent_username)
    except User.DoesNotExist:
        return JsonResponse({"error": "Agent not found"}, status=404)

    # Get or create agent state
    agent_state, created = AgentState.objects.get_or_create(agent=agent_user)

    # ✅ PATCH 3: Check if agent is busy
    if agent_state.busy:
        # Queue the transfer
        TransferQueue.objects.create(
            agent_state=agent_state,
            call_id=call_id or '',
            from_number=from_number or 'Unknown'
        )
        print(f"[TRANSFER] Agent {agent_username} is busy → Queued transfer from {from_number}")
        return JsonResponse({
            "status": "queued",
            "message": f"Agent busy - transfer queued",
            "position": TransferQueue.objects.filter(
                agent_state=agent_state,
                status='queued'
            ).count()
        })

    # Agent is free - send transfer immediately
    agent_state.busy = True
    agent_state.current_call_id = call_id
    agent_state.save()

    # Send via WebSocket to agent
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        f"agent_{agent_username}",
        {
            "type": "incoming_transfer",
            "from": from_number or "Unknown",
            "call_id": call_id or ""
        }
    )

    print(f"[TRANSFER] Sent to agent {agent_username} from {from_number}")
    return JsonResponse({"status": "sent", "agent": agent_username})


# ✅ PATCH 6: Agent Free API (dequeue logic)
@csrf_exempt
@require_POST
def agent_free(request):
    """
    Agent notifies backend that call ended and they are now free.
    Dequeue next transfer if any.
    """
    try:
        data = json.loads(request.body)
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    agent_username = data.get('agent')
    
    if not agent_username:
        return JsonResponse({"error": "Agent username required"}, status=400)

    try:
        agent_user = User.objects.get(username=agent_username)
    except User.DoesNotExist:
        return JsonResponse({"error": "Agent not found"}, status=404)

    # Get agent state
    try:
        agent_state = AgentState.objects.get(agent=agent_user)
    except AgentState.DoesNotExist:
        return JsonResponse({"error": "Agent state not found"}, status=404)

    # Mark agent as free
    agent_state.busy = False
    agent_state.current_call_id = None
    agent_state.last_call_ended = timezone.now()
    agent_state.save()

    print(f"[AGENT] {agent_username} is now FREE")

    # ✅ Dequeue next transfer if any
    queued_transfer = TransferQueue.objects.filter(
        agent_state=agent_state,
        status='queued'
    ).order_by('queued_at').first()

    if queued_transfer:
        # Mark agent as busy again
        agent_state.busy = True
        agent_state.current_call_id = queued_transfer.call_id
        agent_state.save()

        # Mark transfer as processed
        queued_transfer.status = 'transferred'
        queued_transfer.processed_at = timezone.now()
        queued_transfer.save()

        # Send dequeued transfer to agent
        channel_layer = get_channel_layer()
        async_to_sync(channel_layer.group_send)(
            f"agent_{agent_username}",
            {
                "type": "incoming_transfer",
                "from": queued_transfer.from_number,
                "call_id": queued_transfer.call_id
            }
        )

        print(f"[TRANSFER] Dequeued transfer to {agent_username} from {queued_transfer.from_number}")
        return JsonResponse({
            "status": "dequeued",
            "from": queued_transfer.from_number,
            "remaining_queue": TransferQueue.objects.filter(
                agent_state=agent_state,
                status='queued'
            ).count()
        })

    return JsonResponse({"status": "free", "queued": 0})
