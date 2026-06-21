"""
WERD Backend Main Application

FastAPI entry point integrating all core services:
- SQLite (via aiosqlite)
- In-memory Cache
- ChromaDB RAG Engine
- Socket.IO (via websocket_manager)
- File Watcher
- Ollama LLM Client
"""

import asyncio
import logging
import socketio
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend.core.config import settings
from backend.core.file_watcher import file_watcher
from backend.core.llm_client import OllamaClient
from backend.core.rag_engine import rag_engine
from backend.core.vault_indexer import vault_indexer
from backend.core.websocket_manager import sio
from backend.db.database import db
from backend.services.cache_service import cache

# Configure logging
logging.basicConfig(
    level=getattr(logging, settings.log_level.upper()),
    format="%(asctime)s - %(name)s - %(levelname)s - %(message)s",
)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Lifecycle manager for startup and shutdown of all connected services."""
    logger.info("Starting up WERD backend services...")

    # 1. Database
    await db.connect()
    await db.run_migrations()

    # 2. In-memory Cache
    await cache.connect()

    # 3. ChromaDB RAG Engine
    await rag_engine.connect()

    # 4. Vault Indexer
    vault_indexer.discover_skills()

    # 5. File Watcher
    file_watcher.start()

    logger.info("All services started successfully.")
    
    yield

    # Shutdown
    logger.info("Shutting down WERD backend services...")
    file_watcher.stop()
    await rag_engine.close()
    await cache.close()
    await db.close()
    logger.info("Shutdown complete.")


# Initialize FastAPI app
app = FastAPI(
    title="WERD API",
    description="Local LLM IDE with Sequential Multi-Agent Workflow",
    version="1.0.0",
    lifespan=lifespan,
)

# CORS Middleware
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Mount Socket.IO app to FastAPI
socket_app = socketio.ASGIApp(sio, other_asgi_app=app)

# Include API Router
from backend.api.endpoints import router as api_router
app.include_router(api_router)

@app.get("/api/health")
async def health_check():
    """System health dashboard."""
    # Check Ollama
    llm = OllamaClient()
    ollama_health = await llm.check_health()
    await llm.close()

    # Check ChromaDB RAG
    rag_stats = rag_engine.get_stats()

    # Vault
    skills_count = len(vault_indexer.skills)

    return {
        "status": "online",
        "version": "1.0.0",
        "services": {
            "database": "healthy",  # Handled by lifespan
            "cache": "healthy",  # Always healthy (in-memory)
            "rag_engine": rag_stats.get("status", "offline"),
            "embedding_model": settings.embedding_model,
            "ollama": ollama_health,
        },
        "vault": {
            "skills_loaded": skills_count,
            "skill_chunks": rag_stats.get("skill_chunks", 0),
            "path": settings.vault_path
        }
    }


@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler to ensure JSON responses on error."""
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "message": str(exc)},
    )


# To run the server during dev:
# uvicorn backend.api.main:socket_app --host 0.0.0.0 --port 8000 --reload
