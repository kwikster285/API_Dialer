import json
import logging
from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib import messages
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from django.conf import settings
from django.urls import reverse
from .models import AgentProfile
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer
from signalwire.rest import Client as SignalWireClient # Requires pip install signalwire

logger = logging.getLogger(__name__)

def login_view(request):
    if request.method == 'POST':
        username = request.POST.get('username')
        password = request.POST.get('password')
        
        user = authenticate(request, username=username, password=password)
        
        if user is not None:
            login(request, user)
            
            # Check if user is an agent
            try:
                agent_profile = AgentProfile.objects.get(user=user)
                if agent_profile.is_agent and agent_profile.status == 'active':
                    return redirect('agent_dashboard')
                else:
                    return redirect('softphone')
            except AgentProfile.DoesNotExist:
                # Regular admin user
                return redirect('softphone')
        else:
            messages.error(request, 'Invalid username or password')
    
    return render(request, 'accounts/login.html')

@login_required
def logout_view(request):
    logout(request)
    return redirect('login')

@login_required
def agent_dashboard(request):
    # Check if user is an active agent
    try:
        agent_profile = AgentProfile.objects.get(user=request.user)
        if not agent_profile.is_agent or agent_profile.status != 'active':
            return redirect('softphone')
    except AgentProfile.DoesNotExist:
        return redirect('softphone')
    
    return render(request, 'dialer/agent_dashboard.html', {
        'agent': agent_profile
    })

def is_admin(user):
    """Check if user is admin (not agent)"""
    try:
        agent_profile = AgentProfile.objects.get(user=user)
        return not agent_profile.is_agent
    except AgentProfile.DoesNotExist:
        return True  # Superusers without agent profile are admins

@login_required
@user_passes_test(is_admin)
def manage_agents(request):
    agents = AgentProfile.objects.all()
    return render(request, 'dialer/manage_agents.html', {'agents': agents})

@login_required
@user_passes_test(is_admin)
def add_agent(request):
    if request.method == 'POST':
        username = request.POST.get('username')
        password = request.POST.get('password')
        sip_username = request.POST.get('sip_username')
        sip_password = request.POST.get('sip_password')
        sip_domain = request.POST.get('sip_domain')
        extension = request.POST.get('extension')
        status = request.POST.get('status', 'active')
        
        # Create user
        from django.contrib.auth.models import User
        user = User.objects.create_user(username=username, password=password)
        
        # Create agent profile
        agent = AgentProfile.objects.create(
            user=user,
            is_agent=True,
            sip_username=sip_username,
            sip_password=sip_password,
            sip_domain=sip_domain,
            extension=extension,
            status=status
        )
        
        messages.success(request, f'Agent {username} added successfully')
        return redirect('manage_agents')
    
    return render(request, 'dialer/add_agent.html')

@login_required
@user_passes_test(is_admin)
def update_agent(request, agent_id):
    agent = get_object_or_404(AgentProfile, id=agent_id)
    
    if request.method == 'POST':
        agent.sip_username = request.POST.get('sip_username')
        agent.sip_password = request.POST.get('sip_password')
        agent.sip_domain = request.POST.get('sip_domain')
        agent.extension = request.POST.get('extension')
        agent.status = request.POST.get('status')
        
        # Update password if provided
        password = request.POST.get('password')
        if password:
            agent.user.set_password(password)
            agent.user.save()
        
        agent.save()
        messages.success(request, f'Agent {agent.user.username} updated successfully')
        return redirect('manage_agents')
    
    return render(request, 'dialer/update_agent.html', {'agent': agent})

@login_required
@user_passes_test(is_admin)
def delete_agent(request, agent_id):
    agent = get_object_or_404(AgentProfile, id=agent_id)
    user = agent.user
    agent.delete()
    user.delete()
    
    messages.success(request, f'Agent {user.username} deleted successfully')
    return redirect('manage_agents')

@csrf_exempt
@require_POST
def admin_connected(request):
    """API endpoint for admin to notify when connected"""
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        "agents",
        {
            "type": "admin_connected",
            "message": "Admin is now connected"
        }
    )
    return JsonResponse({"status": "success"})

@csrf_exempt
@require_POST
def admin_disconnected(request):
    """API endpoint for admin to notify when disconnected"""
    channel_layer = get_channel_layer()
    async_to_sync(channel_layer.group_send)(
        "agents",
        {
            "type": "admin_disconnected", 
            "message": "Admin is now disconnected"
        }
    )
    return JsonResponse({"status": "success"})

# ✅ PATCH 2: SERVER-SIDE TRANSFER API (Keep this if needed for legacy or manual transfer)
@csrf_exempt
@require_POST
def transfer_call(request):
    """
    Server-side call transfer using SignalWire bridge
    """
    try:
        data = json.loads(request.body)
        call_sid = data.get("call_sid")
        agent = data.get("agent")  # sip:john@domain
        
        if not call_sid or not agent:
            return JsonResponse({"status": "error", "message": "Missing call_sid or agent"}, status=400)
        
        response = {
            "instructions": [
                {
                    "connect": {
                        "endpoint": [{"type": "sip", "uri": agent}]
                    }
                }
            ]
        }
        return JsonResponse(response)
        
    except Exception as e:
        return JsonResponse({"status": "error", "message": str(e)}, status=500)

# ✅ PATCH 5: EXECUTE SERVER-SIDE CAMPAIGN CALL
@csrf_exempt
@require_POST
def execute_campaign_call(request):
    """
    Initiates a call from Server -> Customer.
    When Customer answers, it connects to the Agent via LaML.
    """
    try:
        data = json.loads(request.body)
        number = data.get('number')
        agent = data.get('agent') # username e.g. 'john'
        
        if not number:
             return JsonResponse({'status': 'error', 'message': 'No number provided'}, status=400)

        # Get credentials from settings
        project_id = getattr(settings, 'SIGNALWIRE_PROJECT_ID', None)
        api_token = getattr(settings, 'SIGNALWIRE_API_TOKEN', None)
        space_url = getattr(settings, 'SIGNALWIRE_SPACE_URL', None)
        from_number = getattr(settings, 'SIGNALWIRE_FROM_NUMBER', '+1234567890') # Fallback or must be set
        
        if not project_id or not api_token or not space_url:
             return JsonResponse({'status': 'error', 'message': 'SignalWire credentials missing on server'}, status=500)
             
        client = SignalWireClient(project_id, api_token, signalwire_space_url=space_url)
        
        # Construct the URL that SignalWire will fetch when customer answers
        # We need absolute URL
        # domain = request.build_absolute_uri('/')[:-1] 
        # But for localhost/ngrok, we need the public URL. 
        # If running locally without tunnel, SignalWire can't hit localhost. 
        # Assuming user has configured SITE_URL or we use request.build_absolute_uri
        
        connect_url = request.build_absolute_uri(reverse('connect_agent_laml'))
        if agent:
             connect_url += f"?agent={agent}"
             
        print(f"[CAMPAIGN] Creating call to {number} from {from_number}. LaML URL: {connect_url}")

        call = client.calls.create(
            to=number,
            from_=from_number,
            url=connect_url
        )
        
        return JsonResponse({'status': 'success', 'call_sid': call.sid})

    except Exception as e:
        print(f"[CAMPAIGN] Error executing call: {e}")
        return JsonResponse({'status': 'error', 'message': str(e)}, status=500)

@csrf_exempt
def connect_agent_laml(request):
    """
    LaML endpoint returns XML to bridge to Agent SIP
    """
    agent = request.GET.get("agent")
    
    # If agent not provided, maybe default or queue?
    # For now assume agent param is passed or strict mapping
    
    if not agent:
         # Just play a message if no agent
         response = {
             "instructions": [{"play": {"url": "https://sinergyds.blob.core.windows.net/signalwire/prompts/error.mp3"}}]
         }
         return JsonResponse(response)

    # Construct SIP URI
    # We need the domain.
    # We can get it from settings or use the one from request if we trust it?
    # Better to look up AgentProfile if 'agent' is just username
    
    sip_uri = agent # Default assumption: full URI or we construct
    if '@' not in agent:
         # It's a username, find profile or construct
         # Try finding agent
         try:
             # Case insensitive search
             # But 'agent' might be just the name 'john' passed from JS
             # We need the SIP domain. 
             # Let's assume standard domain from settings or DB
             # For simplicity, if passed from JS as 'john', we need domain.
             # JS variable `this.agent` was just username usually.
             
             # Let's try to query DB
             # AgentProfile.objects.filter(user__username=agent).first()
             pass
         except:
             pass
             
         # Fallback: construct using SIGNALWIRE_SPACE_URL if possible
         # e.g. sip:john@kwikster285.sip.signalwire.com
         
         sw_space = getattr(settings, 'SIGNALWIRE_SPACE_URL', 'example.sip.signalwire.com')
         # remove protocol
         sw_domain = sw_space.replace('https://', '').replace('/', '')
         sip_uri = f"sip:{agent}@{sw_domain}"

    print(f"[LaML] Connecting customer to agent: {sip_uri}")

    response = {
        "instructions": [
            {
                "connect": {
                    "endpoint": [
                        { "type": "sip", "uri": sip_uri }
                    ]
                }
            }
        ]
    }

    return JsonResponse(response)

def home(request):
    if not request.user.is_authenticated:
        return redirect('login')
    
    # Check if user is agent
    try:
        agent_profile = AgentProfile.objects.get(user=request.user)
        if agent_profile.is_agent and agent_profile.status == 'active':
            return redirect('agent_dashboard')
    except AgentProfile.DoesNotExist:
        pass  # Admin user
    
    return render(request, 'dialer/index.html')
