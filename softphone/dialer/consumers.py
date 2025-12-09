import json
from channels.generic.websocket import AsyncWebsocketConsumer

class CallControlConsumer(AsyncWebsocketConsumer):
    async def connect(self):
        self.agent_id = self.scope["url_route"]["kwargs"]["agent_id"]
        self.group_name = f"agent_{self.agent_id}"

        await self.channel_layer.group_add(
            self.group_name,
            self.channel_name
        )

        await self.accept()

    async def disconnect(self, close_code):
        await self.channel_layer.group_discard(
            self.group_name,
            self.channel_name
        )

    async def receive(self, text_data=None, bytes_data=None):
        # optional debugging
        pass

    async def make_call(self, event):
        # event looks like: {"type": "make_call", "to": "+123456"}
        await self.send(text_data=json.dumps({
            "action": "make_call",
            "to": event.get("to")
        }))
