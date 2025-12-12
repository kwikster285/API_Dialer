from django.http import JsonResponse
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
import json

def trigger_call(request, agent_id):
    if request.method != "POST":
        return JsonResponse({"error": "Only POST allowed"}, status=405)

    try:
        body = json.loads(request.body)
    except:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    number = body.get("to")
    if not number:
        return JsonResponse({"error": "Missing 'to' number"}, status=400)

    group_name = f"agent_{agent_id}"
    channel_layer = get_channel_layer()

    async_to_sync(channel_layer.group_send)(
        group_name,
        {
            "type": "make_call",
            "to": number
        }
    )

    return JsonResponse({
        "status": "Call Triggered",
        "agent": agent_id,
        "to": number
    })
