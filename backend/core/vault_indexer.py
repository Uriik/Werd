"""
WERD Vault Indexer

Scans the Obsidian Vault recursively to discover available skills.
Maps skill names to their file paths and stores metadata in ChromaDB.
"""

import logging
from pathlib import Path
from typing import Dict, Optional

from backend.core.config import settings

logger = logging.getLogger(__name__)


class SkillInfo:
    def __init__(self, name: str, path: str, section: str):
        self.name = name
        self.path = path
        self.section = section
        
    def to_dict(self):
        return {
            "name": self.name,
            "path": self.path,
            "section": self.section
        }


class VaultIndexer:
    """Discovers and parses skills from the Obsidian Vault."""

    def __init__(self):
        self.vault_base = Path(settings.vault_path) if settings.vault_path else None
        
        # Cache of discovered skills
        self.skills: Dict[str, SkillInfo] = {}

    def discover_skills(self) -> Dict[str, SkillInfo]:
        """
        Recursively scan the vault for markdown files.
        Ignores hidden folders (like .obsidian, .git, .trash).
        Returns a dict mapping skill name to SkillInfo.
        """
        self.skills = {}
        
        # Re-eval vault base in case settings changed
        self.vault_base = Path(settings.vault_path) if settings.vault_path else None
        
        if not self.vault_base or not self.vault_base.exists():
            logger.error("Vault base path is not set or does not exist.")
            return self.skills
            
        if not (self.vault_base / ".obsidian").exists():
            logger.error(f"The selected folder is not an Obsidian Vault: {self.vault_base}")
            return self.skills

        for md_file in self.vault_base.rglob("*.md"):
            # Check if any parent directory is hidden (starts with .)
            # For example: .obsidian, .trash
            is_hidden = any(part.startswith('.') for part in md_file.relative_to(self.vault_base).parts[:-1])
            if is_hidden:
                continue

            # Determine section by immediate parent folder name
            parent_dir = md_file.parent
            if parent_dir == self.vault_base:
                section = "Uncategorized"
            else:
                section = parent_dir.name
                
            skill_name = md_file.stem  # Filename without .md
            
            self.skills[skill_name] = SkillInfo(
                name=skill_name,
                path=str(md_file),
                section=section
            )
                        
        logger.info(f"Discovered {len(self.skills)} skills from {self.vault_base.name}")
        return self.skills

    def get_skill_path(self, skill_name: str) -> Optional[str]:
        """Get the absolute path for a given skill name."""
        skill = self.skills.get(skill_name)
        if skill:
            return skill.path
        return None

# Singleton indexer
vault_indexer = VaultIndexer()
