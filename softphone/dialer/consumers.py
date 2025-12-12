import json
from channels.generic.websocket import AsyncWebsocketConsumer

class CallControlConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.agent_id = self.scope["url_route"]["kwargs"]["agent_id"]
        self.group_name = f"agent_{self.agent_id}"

        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive(self, text_data=None, bytes_data=None):
        pass

    async def make_call(self, event):
        await self.send(text_data=json.dumps({
            "action": "make_call",
            "to": event.get("to")
        }))

class AgentsConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        # Join the "agents" group
        await self.channel_layer.group_add("agents", self.channel_name)
        await self.accept()

    async def disconnect(self, code):
        # Leave the "agents" group
        await self.channel_layer.group_discard("agents", self.channel_name)

    async def receive(self, text_data):
        try:
            data = json.loads(text_data)
            message_type = data.get('type')
            
            if message_type == 'agent_connect':
                # Agent connected - could log this or handle as needed
                await self.send(text_data=json.dumps({
                    'type': 'agent_connected',
                    'message': f"Agent {data.get('user')} connected"
                }))
        except json.JSONDecodeError:
            pass

    async def admin_connected(self, event):
        """Handle admin connected broadcast"""
        await self.send(text_data=json.dumps({
            'type': 'admin_connected',
            'message': event.get('message', 'Admin is now connected')
        }))

    async def admin_disconnected(self, event):
        """Handle admin disconnected broadcast"""
        await self.send(text_data=json.dumps({
            'type': 'admin_disconnected',
            'message': event.get('message', 'Admin is now disconnected')
        }))
