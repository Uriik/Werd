"""
WERD Cache Service

In-memory cache service for session management, debounce tracking,
and ephemeral state storage. Zero external dependencies.
"""

import asyncio
import json
import logging
import time
from typing import Any, Optional

logger = logging.getLogger(__name__)


class CacheService:
    """In-memory cache with TTL support. Replaces Redis."""

    def __init__(self):
        self._store: dict[str, Any] = {}
        self._ttls: dict[str, float] = {}  # key -> expiry timestamp
        self._cleanup_task: Optional[asyncio.Task] = None

    async def connect(self):
        """Initialize the cache (start cleanup loop)."""
        try:
            self._cleanup_task = asyncio.create_task(self._cleanup_loop())
            logger.info("In-memory cache initialized")
        except Exception as e:
            logger.error(f"Failed to initialize cache: {e}")

    async def close(self):
        """Shutdown the cache."""
        if self._cleanup_task:
            self._cleanup_task.cancel()
            try:
                await self._cleanup_task
            except asyncio.CancelledError:
                pass
        self._store.clear()
        self._ttls.clear()
        logger.info("Cache closed")

    async def _cleanup_loop(self):
        """Periodically clean expired keys."""
        while True:
            try:
                await asyncio.sleep(30)  # Run every 30 seconds
                now = time.time()
                expired = [k for k, exp in self._ttls.items() if exp <= now]
                for key in expired:
                    self._store.pop(key, None)
                    self._ttls.pop(key, None)
            except asyncio.CancelledError:
                break
            except Exception:
                pass

    async def get(self, key: str) -> Optional[Any]:
        """Get parsed JSON value from cache."""
        # Check TTL
        if key in self._ttls and time.time() > self._ttls[key]:
            self._store.pop(key, None)
            self._ttls.pop(key, None)
            return None

        val = self._store.get(key)
        if val is not None:
            try:
                return json.loads(val) if isinstance(val, str) else val
            except json.JSONDecodeError:
                return val
        return None

    async def set(self, key: str, value: Any, ttl: Optional[int] = None):
        """Set JSON value in cache with optional TTL in seconds."""
        serialized = json.dumps(value) if not isinstance(value, str) else value
        self._store[key] = serialized
        if ttl is not None:
            self._ttls[key] = time.time() + ttl
        elif key in self._ttls:
            del self._ttls[key]

    async def delete(self, key: str):
        """Delete key from cache."""
        self._store.pop(key, None)
        self._ttls.pop(key, None)

    async def is_debounced(self, key: str, window_seconds: int = 1) -> bool:
        """
        Check if an action is debounced.
        Returns True if it's currently debounced (should be skipped).
        Sets the debounce flag if it's not debounced.
        """
        now = time.time()

        # Check if key exists and hasn't expired
        if key in self._ttls and now < self._ttls[key]:
            return True  # Still debounced

        # Set the debounce
        self._store[key] = "1"
        self._ttls[key] = now + window_seconds
        return False

    @property
    def is_healthy(self) -> bool:
        """Always healthy since it's in-memory."""
        return True


# Singleton cache service
cache = CacheService()
