from django.shortcuts import render, redirect, get_object_or_404
from django.contrib.auth import authenticate, login, logout
from django.contrib.auth.decorators import login_required, user_passes_test
from django.contrib import messages
from django.http import JsonResponse, HttpResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from .models import AgentProfile
from django.conf import settings
from django.urls import reverse
import json
from signalwire.rest import Client as SignalWireClient
from asgiref.sync import async_to_sync
from channels.layers import get_channel_layer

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

@csrf_exempt
def request_transfer(request):
    return JsonResponse({'error': 'Deprecated. Use SIP REFER.'}, status=410)

@csrf_exempt
def bridge_xml(request):
    return HttpResponse("<Response><Hangup/></Response>", content_type='application/xml')
