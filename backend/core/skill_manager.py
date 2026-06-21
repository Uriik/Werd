"""
WERD Skill Manager

Handles processing, chunking, and indexing Obsidian Vault skills into ChromaDB.
"""

import logging
import re
from pathlib import Path
from typing import List, Optional

from backend.core.rag_engine import rag_engine
from backend.core.vault_indexer import vault_indexer

logger = logging.getLogger(__name__)


class SkillManager:
    """Manages the lifecycle of skills between Obsidian and ChromaDB."""
    
    def __init__(self):
        # Regex to split markdown by ## headers
        self.header_pattern = re.compile(r'(?:^|\n)(##\s+.*?)(?=\n##\s|\Z)', re.DOTALL)
        
    async def sync_all_skills(self):
        """Index all discovered skills into ChromaDB."""
        skills = vault_indexer.discover_skills()
        count = 0
        
        for name, info in skills.items():
            success = await self.index_skill(name, info.path, info.section)
            if success:
                count += 1
                
        logger.info(f"Successfully synced {count}/{len(skills)} skills to ChromaDB")
        return count
        
    async def index_skill(self, skill_name: str, file_path: str, section: str = "Uncategorized") -> bool:
        """Read a markdown file, chunk it by headers, and store in ChromaDB."""
        path = Path(file_path)
        if not path.exists():
            logger.error(f"Cannot index skill {skill_name}, file not found: {file_path}")
            return False
            
        try:
            content = path.read_text(encoding='utf-8')
            
            # First, clean existing chunks for this skill to avoid duplicates
            await rag_engine.remove_skill(skill_name)
            
            # Extract chunks
            chunks = self._chunk_markdown(content)
            
            if not chunks:
                # If no ## headers, just index the whole file as one chunk
                await rag_engine.add_skill_chunk(
                    content=content,
                    skill_name=skill_name,
                    section=section,
                    source_file=file_path
                )
                logger.debug(f"Indexed {skill_name} as a single chunk")
                return True
                
            # Index each chunk
            for idx, chunk_content in enumerate(chunks):
                await rag_engine.add_skill_chunk(
                    content=chunk_content,
                    skill_name=skill_name,
                    section=section,
                    source_file=file_path
                )
                
            logger.debug(f"Indexed {skill_name} into {len(chunks)} chunks")
            return True
            
        except Exception as e:
            logger.error(f"Failed to index skill {skill_name}: {e}")
            return False
            
    def _chunk_markdown(self, markdown_text: str) -> List[str]:
        """
        Split markdown text into chunks based on '## ' headers.
        Includes the header in the chunk.
        """
        # Find all matches of the pattern
        matches = self.header_pattern.findall(markdown_text)
        
        # If there's text before the first '## ' header, extract it
        first_header_match = re.search(r'(?:^|\n)##\s+', markdown_text)
        chunks = []
        
        if first_header_match and first_header_match.start() > 0:
            intro_chunk = markdown_text[:first_header_match.start()].strip()
            if intro_chunk:
                chunks.append(intro_chunk)
                
        # Add the matched header blocks
        for match in matches:
            chunk = match.strip()
            if chunk:
                chunks.append(chunk)
                
        return chunks

# Singleton skill manager
skill_manager = SkillManager()
