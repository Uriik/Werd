"""
WERD RAG Engine

ChromaDB embedded integration for semantic search and skill indexing.
Uses sentence-transformers (all-MiniLM-L6-v2) locally for embeddings.
Zero external dependencies — no Docker, no Weaviate.
"""

import logging
import uuid
from pathlib import Path
from typing import List, Dict, Any, Optional

import chromadb
from chromadb.utils.embedding_functions import SentenceTransformerEmbeddingFunction

from backend.core.config import settings

logger = logging.getLogger(__name__)


class RagEngine:
    """Manages embedded ChromaDB vector database for semantic search."""

    def __init__(self):
        self.client: Optional[chromadb.ClientAPI] = None
        self.embedding_fn = None
        self.skills_collection = None
        self.docs_collection = None
        self._ready = False

    async def connect(self):
        """Initialize ChromaDB persistent client and embedding function."""
        try:
            # Resolve storage path
            db_path = settings.resolved_chromadb_path
            db_path.mkdir(parents=True, exist_ok=True)

            # Initialize embedding function (downloads model on first run ~90MB)
            logger.info(f"Loading embedding model: {settings.embedding_model}")
            self.embedding_fn = SentenceTransformerEmbeddingFunction(
                model_name=settings.embedding_model
            )

            # Initialize persistent ChromaDB client
            self.client = chromadb.PersistentClient(path=str(db_path))

            # Get or create collections
            self.skills_collection = self.client.get_or_create_collection(
                name="skill_chunks",
                embedding_function=self.embedding_fn,
                metadata={"description": "Chunks of markdown files from the Obsidian Vault skills"}
            )

            self.docs_collection = self.client.get_or_create_collection(
                name="project_docs",
                embedding_function=self.embedding_fn,
                metadata={"description": "Chunks of project documentation and workspace files"}
            )

            self._ready = True
            logger.info(f"ChromaDB connected at {db_path} with {self.skills_collection.count()} skill chunks")

        except Exception as e:
            logger.error(f"Failed to initialize ChromaDB: {e}")
            self._ready = False

    async def close(self):
        """Cleanup (ChromaDB persistent client auto-saves)."""
        self._ready = False
        self.client = None
        self.skills_collection = None
        self.docs_collection = None

    @property
    def is_ready(self) -> bool:
        return self._ready and self.client is not None

    async def add_skill_chunk(self, content: str, skill_name: str, section: str, source_file: str):
        """Insert a skill chunk into ChromaDB."""
        if not self.is_ready:
            return

        chunk_id = str(uuid.uuid4())
        self.skills_collection.add(
            ids=[chunk_id],
            documents=[content],
            metadatas=[{
                "skill_name": skill_name,
                "section": section,
                "source_file": source_file
            }]
        )

    async def remove_skill(self, skill_name: str):
        """Delete all chunks for a specific skill."""
        if not self.is_ready:
            return

        # ChromaDB requires IDs to delete, so we query first
        try:
            results = self.skills_collection.get(
                where={"skill_name": skill_name}
            )
            if results and results["ids"]:
                self.skills_collection.delete(ids=results["ids"])
        except Exception as e:
            logger.error(f"Failed to remove skill {skill_name}: {e}")

    async def search_context(self, query: str, limit: int = 4, skill_names: Optional[List[str]] = None) -> List[Dict[str, Any]]:
        """
        Perform semantic search for context across skills.
        Filters by specific skills if provided.
        """
        if not self.is_ready:
            logger.warning("ChromaDB not ready, returning empty context")
            return []

        try:
            # Build filter
            where_filter = None
            if skill_names and len(skill_names) > 0:
                if len(skill_names) == 1:
                    where_filter = {"skill_name": skill_names[0]}
                else:
                    where_filter = {"skill_name": {"$in": skill_names}}

            # Execute semantic search
            results = self.skills_collection.query(
                query_texts=[query],
                n_results=limit,
                where=where_filter
            )

            chunks = []
            if results and results["documents"] and results["documents"][0]:
                for i, doc in enumerate(results["documents"][0]):
                    metadata = results["metadatas"][0][i] if results["metadatas"] else {}
                    distance = results["distances"][0][i] if results["distances"] else 0
                    chunks.append({
                        "content": doc,
                        "skill_name": metadata.get("skill_name", "Unknown"),
                        "section": metadata.get("section", ""),
                        "score": 1 - distance  # Convert distance to similarity score
                    })

            return chunks

        except Exception as e:
            logger.error(f"ChromaDB search failed: {e}")
            return []

    def get_stats(self) -> Dict[str, Any]:
        """Get statistics about the vector database."""
        if not self.is_ready:
            return {"status": "offline", "chunks": 0}

        return {
            "status": "online",
            "skill_chunks": self.skills_collection.count(),
            "doc_chunks": self.docs_collection.count(),
            "model": settings.embedding_model,
            "path": str(settings.resolved_chromadb_path)
        }


# Singleton RAG engine
rag_engine = RagEngine()
