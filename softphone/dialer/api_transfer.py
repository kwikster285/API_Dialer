from django.views.decorators.csrf import csrf_exempt
from django.http import JsonResponse, HttpResponseBadRequest
import json

@csrf_exempt
def api_transfer(request):
    """
    Endpoint to acknowledge client-side request to transfer a call.
    In a real scenario, this would trigger a server-side SIP REFER or 
    create a new call leg using the provider's REST API (e.g. SignalWire/Twilio).
    """
    if request.method != 'POST':
        return HttpResponseBadRequest('POST only')
    try:
        payload = json.loads(request.body.decode())
        agent = payload.get('agent')
        call_id = payload.get('call_id')
        from_number = payload.get('from', 'unknown')
        
        print(f"[API TRANSFER] Request to transfer call {call_id} (from {from_number}) to agent {agent}")
        
        # TODO: Implement provider-specific bridging logic here.
        # Example for SignalWire: 
        # python-signalwire-client to create a conference or dial the agent leg.
        
        return JsonResponse({
            'status': 'ok', 
            'message': 'Transfer requested', 
            'agent': agent, 
            'call_id': call_id
        })
    except Exception as e:
        print(f"[API TRANSFER] Error: {e}")
        return JsonResponse({'status': 'error', 'message': str(e)}, status=500)
