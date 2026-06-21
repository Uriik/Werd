"""
WERD WebSocket Manager

Socket.IO integration for real-time communication between backend and frontend.
Handles namespaces, rooms, and broadcasting events.
"""

import json
import logging
from typing import Any, Dict, Optional

import socketio

logger = logging.getLogger(__name__)

# Async Server with ASGI application integration
sio = socketio.AsyncServer(
    async_mode="asgi",
    cors_allowed_origins="*",  # In production, restrict this
    logger=False,
    engineio_logger=False
)

class WebSocketManager:
    """Helper class to interact with Socket.IO from the backend."""
    
    def __init__(self, server: socketio.AsyncServer):
        self.sio = server

    async def emit(self, event: str, data: Any, namespace: Optional[str] = None, room: Optional[str] = None):
        """Emit an event to clients."""
        try:
            await self.sio.emit(event, data, namespace=namespace, room=room)
        except Exception as e:
            logger.error(f"Failed to emit socket.io event '{event}': {e}")

    async def broadcast_workflow_event(self, event_type: str, data: dict):
        """Broadcast workflow status changes."""
        await self.emit(event_type, data, namespace="/workflow")
        
    async def broadcast_file_event(self, event_type: str, data: dict):
        """Broadcast file system changes to explorer."""
        await self.emit("file_event", {"type": event_type, "data": data}, namespace="/explorer")
        
    async def broadcast_agent_status(self, agent_name: str, status: str, data: dict = None):
        """Broadcast agent progress in chat/terminal."""
        payload = {"agent": agent_name, "status": status}
        if data:
            payload.update(data)
        await self.emit(f"agent:{agent_name}:{status}", payload, namespace="/chat")

ws_manager = WebSocketManager(sio)

# --- Namespaces Setup ---

@sio.on("connect", namespace="/workflow")
async def on_workflow_connect(sid, environ):
    logger.info(f"[Socket.IO] Client {sid} connected to /workflow")

@sio.on("connect", namespace="/explorer")
async def on_explorer_connect(sid, environ):
    logger.info(f"[Socket.IO] Client {sid} connected to /explorer")

@sio.on("connect", namespace="/chat")
async def on_chat_connect(sid, environ):
    logger.info(f"[Socket.IO] Client {sid} connected to /chat")

@sio.on("disconnect")
async def on_disconnect(sid):
    logger.info(f"[Socket.IO] Client {sid} disconnected")
