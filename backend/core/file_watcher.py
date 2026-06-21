"""
WERD File Watcher

Monitors the workspace directory for file changes and broadcasts
events to the frontend via Socket.IO for the Explorer auto-sync.
"""

import asyncio
import logging
from datetime import datetime
from pathlib import Path
from typing import Dict, Optional

from watchdog.events import FileSystemEvent, FileSystemEventHandler
from watchdog.observers import Observer

from backend.core.config import settings
from backend.core.websocket_manager import ws_manager

logger = logging.getLogger(__name__)


class WorkspaceEventHandler(FileSystemEventHandler):
    """Handles file system events and broadcasts them via WebSocket."""
    
    def __init__(self, workspace_path: str):
        self.workspace_path = Path(workspace_path)
        self.debounce_timer: Dict[str, asyncio.TimerHandle] = {}
        self.loop = asyncio.get_event_loop()
        
        # Files to ignore
        self.ignore_patterns = ['.git', '__pycache__', 'node_modules', '.DS_Store', '.pytest_cache']

    def _should_ignore(self, path: Path) -> bool:
        """Check if path contains any ignored patterns."""
        parts = path.parts
        return any(pattern in parts for pattern in self.ignore_patterns)

    def _debounce(self, key: str, delay: float = 0.5):
        """Debounce rapid events (like multiple saves)."""
        if key in self.debounce_timer:
            self.debounce_timer[key].cancel()
        
        timer = self.loop.call_later(
            delay, 
            lambda: self.debounce_timer.pop(key, None)
        )
        self.debounce_timer[key] = timer

    def _broadcast_async(self, **kwargs):
        """Schedule the broadcast coroutine in the running loop."""
        asyncio.run_coroutine_threadsafe(
            ws_manager.broadcast_file_event(kwargs.get("event_type"), kwargs),
            self.loop
        )

    def on_created(self, event: FileSystemEvent):
        file_path = Path(event.src_path)
        if self._should_ignore(file_path):
            return
            
        try:
            relative_path = str(file_path.relative_to(self.workspace_path)).replace('\\', '/')
            self._broadcast_async(
                path=relative_path,
                event_type="file_created",
                timestamp=datetime.now().isoformat()
            )
        except ValueError:
            pass # Path not in workspace

    def on_modified(self, event: FileSystemEvent):
        file_path = Path(event.src_path)
        if self._should_ignore(file_path):
            return
            
        try:
            relative_path = str(file_path.relative_to(self.workspace_path)).replace('\\', '/')
            
            # Debounce modify events to avoid spam
            if relative_path in self.debounce_timer:
                self._debounce(relative_path)
                return
                
            self._debounce(relative_path)
            
            self._broadcast_async(
                path=relative_path,
                event_type="modified",
                timestamp=datetime.now().isoformat(),
                size=file_path.stat().st_size if file_path.exists() else 0
            )
        except ValueError:
            pass

    def on_deleted(self, event: FileSystemEvent):
        file_path = Path(event.src_path)
        if self._should_ignore(file_path):
            return
            
        try:
            relative_path = str(file_path.relative_to(self.workspace_path)).replace('\\', '/')
            self._broadcast_async(
                path=relative_path,
                event_type="deleted",
                timestamp=datetime.now().isoformat()
            )
        except ValueError:
            pass

    def on_moved(self, event: FileSystemEvent):
        src_path = Path(event.src_path)
        dest_path = Path(event.dest_path)
        
        if self._should_ignore(dest_path):
            return
            
        try:
            src_relative = str(src_path.relative_to(self.workspace_path)).replace('\\', '/')
            dest_relative = str(dest_path.relative_to(self.workspace_path)).replace('\\', '/')
            
            self._broadcast_async(
                path=src_relative,
                new_path=dest_relative,
                event_type="moved",
                timestamp=datetime.now().isoformat()
            )
        except ValueError:
            pass


class FileWatcher:
    """Manages the watchdog observer for the workspace."""
    
    def __init__(self):
        self.workspace_path = settings.workspace_path
        self.observer: Optional[Observer] = None
        
    def start(self):
        """Start the file watcher in a background thread."""
        Path(self.workspace_path).mkdir(parents=True, exist_ok=True)
        
        event_handler = WorkspaceEventHandler(self.workspace_path)
        self.observer = Observer()
        self.observer.schedule(event_handler, self.workspace_path, recursive=True)
        self.observer.start()
        logger.info(f"File watcher started on {self.workspace_path}")
        
    def stop(self):
        """Stop the file watcher."""
        if self.observer:
            self.observer.stop()
            self.observer.join()
            self.observer = None
            logger.info("File watcher stopped")

    def update_workspace(self, new_path: str):
        """Update the workspace path and restart the watcher if needed."""
        if self.workspace_path == new_path and self.observer:
            return
        
        logger.info(f"Updating file watcher workspace to: {new_path}")
        self.workspace_path = new_path
        self.stop()
        self.start()

# Singleton watcher
file_watcher = FileWatcher()
