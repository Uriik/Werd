"""
WERD Configuration Module

Centralized configuration using pydantic-settings.
Reads from environment variables and .env file.
Paths for Obsidian Vault are configurable (dual-path support).
"""

from pathlib import Path
from typing import Optional
import json
import logging

logger = logging.getLogger(__name__)

from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    """Application settings loaded from environment variables / .env file."""

    # ── Ollama (Native on Windows) ──────────────────────────────
    ollama_host: str = "http://localhost:11434"
    ollama_default_model: str = "qwen2.5-coder:7b"
    ollama_num_parallel: int = 1
    ollama_max_retries: int = 3

    # ── FastAPI Backend ─────────────────────────────────────────
    backend_host: str = "0.0.0.0"
    backend_port: int = 8000
    backend_reload: bool = True
    cors_origins: str = "http://localhost:5173,http://localhost:3000"

    # ── Obsidian Vault Integration ──────────────────────────────
    vault_path: str = ""
    vault_skills_path: Optional[str] = None  # Deprecated in favor of recursive search
    vault_home_index: Optional[str] = None   # Deprecated in favor of recursive search

    # ── Embedded DB Settings ────────────────────────────────────
    embedding_model: str = "all-MiniLM-L6-v2"
    
    # ── Workspace ───────────────────────────────────────────────
    workspace_path: str = "./workspace"

    # ── Token Economy ───────────────────────────────────────────
    max_context_tokens: int = 32000
    max_response_tokens: int = 5000
    max_rag_tokens: int = 3000
    max_skill_tokens: int = 2000
    max_conversation_history: int = 5

    # ── Workflow ────────────────────────────────────────────────
    max_iterations: int = 3
    test_timeout_seconds: int = 60

    # ── Logging ─────────────────────────────────────────────────
    log_level: str = "INFO"

    class Config:
        env_file = ".env"
        env_file_encoding = "utf-8"
        case_sensitive = False

    @property
    def resolved_vault_skills_path(self) -> Path:
        """Resolve skills path from vault_path if not explicitly set."""
        if self.vault_skills_path:
            return Path(self.vault_skills_path)
        return Path(self.vault_path) / "05 - Instrucoes" / "Skills"

    @property
    def resolved_vault_home_index(self) -> Path:
        """Resolve HOME.md path from vault_path if not explicitly set."""
        if self.vault_home_index:
            return Path(self.vault_home_index)
        return Path(self.vault_path) / "HOME.md"

    @property
    def resolved_global_werd_path(self) -> Path:
        """Global directory for user-level data (like the Vault skills vector DB)."""
        p = Path.home() / ".werd"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_project_werd_path(self) -> Path:
        """Project-specific directory for workspace local data (like SQLite)."""
        p = Path(self.workspace_path) / ".werd"
        p.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def resolved_chromadb_path(self) -> Path:
        """Vector DB path is global so skills aren't duplicated across projects."""
        return self.resolved_global_werd_path / "vectordb"

    @property
    def resolved_sqlite_path(self) -> Path:
        """SQLite DB is project-specific to store local conversation checkpoints."""
        return self.resolved_project_werd_path / "werd.db"

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse CORS origins from comma-separated string."""
        return [origin.strip() for origin in self.cors_origins.split(",")]

    def load_global_settings(self):
        """Load user settings from ~/.werd/settings.json to override defaults."""
        settings_file = self.resolved_global_werd_path / "settings.json"
        if settings_file.exists():
            try:
                with open(settings_file, "r", encoding="utf-8") as f:
                    data = json.load(f)
                    if "vault_path" in data:
                        self.vault_path = data["vault_path"]
            except Exception as e:
                logger.error(f"Failed to load global settings: {e}")

    def save_global_settings(self):
        """Save user settings to ~/.werd/settings.json."""
        settings_file = self.resolved_global_werd_path / "settings.json"
        try:
            settings_file.parent.mkdir(parents=True, exist_ok=True)
            data = {"vault_path": self.vault_path}
            with open(settings_file, "w", encoding="utf-8") as f:
                json.dump(data, f, indent=4)
        except Exception as e:
            logger.error(f"Failed to save global settings: {e}")


# Singleton settings instance
settings = Settings()
settings.load_global_settings()
