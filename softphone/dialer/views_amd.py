import requests
import json
import logging
from django.http import HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_http_methods
from .models import AgentProfile

# Configure logging
logger = logging.getLogger(__name__)

def get_available_agent():
    """Get the first available active agent"""
    try:
        agent = AgentProfile.objects.filter(status='active', is_agent=True).first()
        if agent:
            return f"sip:{agent.sip_username}@{agent.sip_domain}"
    except Exception as e:
        logger.error(f"Error getting available agent: {e}")
    return None

# ---------------------------------------------------
# CONFIG - PRODUCTION SETTINGS
# ---------------------------------------------------
PROJECT_ID = "e3edc689-057e-49dd-912d-8220dfe8cb63"
AUTH_TOKEN = "PTaa3461ea71d628450d308319a2c1c367d9586d4589699050"

SPACE_URL = "kwikster987.signalwire.com"
OUTBOUND_NUMBER = "+12013797614"
BASE_URL = "[https://transmeridionally-monologic-wynona.ngrok-free.dev](https://transmeridionally-monologic-wynona.ngrok-free.dev)"

# ---------------------------------------------------
# AMD OPTIMIZATION SETTINGS (HIGHEST ACCURACY)
# ---------------------------------------------------
AMD_CONFIG = {
    "MachineDetection": "Enable",
    "MachineDetectionTimeout": "45",
    "MachineDetectionSilenceTimeout": "3000",
    "MachineDetectionSpeechThreshold": "3000",
    "MachineDetectionSpeechEndThreshold": "2000",
    "MachineWordsThreshold": "9",
}

def get_available_agent():
    """Get the first available active agent"""
    try:
        agent = AgentProfile.objects.filter(status='active', is_agent=True).first()
        if agent:
            return f"sip:{agent.sip_username}@{agent.sip_domain}"
    except Exception as e:
        logger.error(f"Error getting available agent: {e}")
    return None

@csrf_exempt
@require_http_methods(["POST"])
def create_outbound_call(request):
    """Initiates an outbound call with AMD enabled."""
    try:
        data = json.loads(request.body)
        number = data.get("number")
        
        if not number:
            return JsonResponse({"error": "Missing 'number' parameter"}, status=400)
        
        url = f"https://{SPACE_URL}/api/laml/2010-04-01/Accounts/{PROJECT_ID}/Calls.json"
        
        payload = {
            "Url": f"{BASE_URL}/amd/voice-xml/",
            "To": number,
            "From": OUTBOUND_NUMBER,
            "MachineDetection": "DetectMessageEnd",
            "MachineDetectionSilenceTimeout": "3000",
            "MachineDetectionSpeechThreshold": "3000",
            "MachineDetectionSpeechEndThreshold": "2000",
            "MachineDetectionTimeout": "45",
            "MachineWordsThreshold": "9",
            "StatusCallback": f"{BASE_URL}/amd/amd-callback/",
            "StatusCallbackEvent": "initiated ringing answered completed",
            "StatusCallbackMethod": "POST",
        }

        logger.info(f"Creating outbound call to {number} with AMD enabled")
        
        resp = requests.post(url, data=payload, auth=(PROJECT_ID, AUTH_TOKEN), timeout=10)
        resp.raise_for_status()
        
        response_data = resp.json()
        logger.info(f"Call created: {response_data.get('sid', 'N/A')}")
        
        return JsonResponse(response_data)
    
    except json.JSONDecodeError:
        logger.error("Invalid JSON in request body")
        return JsonResponse({"error": "Invalid JSON"}, status=400)
    except requests.exceptions.RequestException as e:
        logger.error(f"SignalWire API error: {str(e)}")
        return JsonResponse({"error": f"API error: {str(e)}"}, status=500)
    except Exception as e:
        logger.error(f"Unexpected error: {str(e)}")
        return JsonResponse({"error": "Internal server error"}, status=500)

@csrf_exempt
@require_http_methods(["POST", "GET"])
def voice_xml(request):
    xml = """
<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Pause length="4"/>
    <Say voice="male">Please wait while we connect your call.</Say>
    <Pause length="2"/>
</Response>
"""
    return HttpResponse(xml, content_type="text/xml")

@csrf_exempt
def amd_callback(request):
    answered_by = request.POST.get("AnsweredBy", "").lower()
    call_sid = request.POST.get("CallSid", "")
    machine_values = ["machine", "machine_start", "machine_end_beep", "fax", "unknown"]
    
    if answered_by in machine_values:
        return HttpResponse("<Response><Hangup/></Response>", content_type="text/xml")
    
    if answered_by == "human":
        return connect_agent(request)
    
    return HttpResponse("<Response><Hangup/></Response>", content_type="text/xml")

@csrf_exempt
@require_http_methods(["POST"])
def connect_agent(request):
    try:
        agent_sip = get_available_agent()
        if not agent_sip:
            return HttpResponse("<Response><Hangup/></Response>", content_type="text/xml")
        
        xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<Response>
    <Dial>
        <Sip>{agent_sip}</Sip>
    </Dial>
</Response>"""
        return HttpResponse(xml, content_type="text/xml")
    except Exception as e:
        return HttpResponse("<Response><Hangup/></Response>", content_type="text/xml")