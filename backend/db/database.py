"""
WERD Database Manager

Async SQLite connection manager using aiosqlite.
Handles connection lifecycle, migrations on startup, and query helpers.
"""

import asyncio
import logging
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

import aiosqlite

from backend.core.config import settings

logger = logging.getLogger(__name__)


class Database:
    """Async SQLite database manager with auto-migration support."""

    def __init__(self, db_path: Optional[str] = None):
        self.db_path = db_path or str(settings.resolved_sqlite_path)
        self._connection: Optional[aiosqlite.Connection] = None
        self._lock = asyncio.Lock()

    async def connect(self):
        """Open database connection and enable WAL mode for better concurrency."""
        # Ensure directory exists
        Path(self.db_path).parent.mkdir(parents=True, exist_ok=True)

        self._connection = await aiosqlite.connect(self.db_path)
        self._connection.row_factory = aiosqlite.Row

        # Enable WAL mode for better concurrent reads
        await self._connection.execute("PRAGMA journal_mode=WAL")
        # Enable foreign keys
        await self._connection.execute("PRAGMA foreign_keys=ON")

        logger.info(f"Database connected: {self.db_path}")

    async def close(self):
        """Close database connection."""
        if self._connection:
            await self._connection.close()
            self._connection = None
            logger.info("Database connection closed")

    @asynccontextmanager
    async def get_connection(self):
        """Context manager for database operations."""
        if not self._connection:
            await self.connect()
        async with self._lock:
            yield self._connection

    async def execute(
        self, query: str, params: tuple = ()
    ) -> aiosqlite.Cursor:
        """Execute a single query."""
        async with self.get_connection() as conn:
            cursor = await conn.execute(query, params)
            await conn.commit()
            return cursor

    async def execute_many(
        self, query: str, params_list: list[tuple]
    ) -> None:
        """Execute a query with multiple parameter sets."""
        async with self.get_connection() as conn:
            await conn.executemany(query, params_list)
            await conn.commit()

    async def fetch_one(
        self, query: str, params: tuple = ()
    ) -> Optional[dict]:
        """Fetch a single row as dict."""
        async with self.get_connection() as conn:
            cursor = await conn.execute(query, params)
            row = await cursor.fetchone()
            if row:
                return dict(row)
            return None

    async def fetch_all(
        self, query: str, params: tuple = ()
    ) -> list[dict]:
        """Fetch all rows as list of dicts."""
        async with self.get_connection() as conn:
            cursor = await conn.execute(query, params)
            rows = await cursor.fetchall()
            return [dict(row) for row in rows]

    async def run_migrations(self):
        """Run all database migrations on startup."""
        from backend.db.migrations import run_all_migrations
        await run_all_migrations(self)
        logger.info("Database migrations completed")


# Singleton database instance
db = Database()
