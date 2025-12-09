# dialer/api_views.py
import json
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer


@csrf_exempt   # Postman testing ke liye, baad me token/auth add kar lena
def trigger_call(request, agent_id):
    if request.method != "POST":
        return JsonResponse({"detail": "Method not allowed"}, status=405)

    # JSON body parse
    try:
        data = json.loads(request.body.decode("utf-8") or "{}")
    except json.JSONDecodeError:
        return JsonResponse({"detail": "Invalid JSON"}, status=400)

    to_number = data.get("to") or data.get("number")

    if not to_number:
        return JsonResponse({"detail": "Missing 'to' field"}, status=400)

    # Channel layer par message bhejo
    channel_layer = get_channel_layer()
    group_name = f"agent_{agent_id}"

    async_to_sync(channel_layer.group_send)(
        group_name,
        {
            "type": "make_call",  # consumers.CallControlConsumer.make_call
            "to": to_number,
        }
    )

    return JsonResponse(
        {
            "detail": "Call command sent to agent",
            "agent_id": agent_id,
            "to": to_number,
        },
        status=200,
    )
