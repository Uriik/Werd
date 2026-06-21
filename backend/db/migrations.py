"""
WERD Database Migrations

Defines the SQLite schema and runs migrations on startup.
"""

import logging

logger = logging.getLogger(__name__)

async def run_all_migrations(db):
    """Run all schema creations."""
    
    # 1. Workflows
    await db.execute("""
        CREATE TABLE IF NOT EXISTS workflows (
            id TEXT PRIMARY KEY,
            spec TEXT NOT NULL,
            task_type TEXT NOT NULL,
            status TEXT NOT NULL,
            iteration INTEGER DEFAULT 0,
            error_summary TEXT,
            tokens_used INTEGER DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 2. Spec-Kit Templates
    await db.execute("""
        CREATE TABLE IF NOT EXISTS spec_kit_templates (
            id TEXT PRIMARY KEY,
            name TEXT UNIQUE NOT NULL,
            task TEXT NOT NULL,
            skills JSON NOT NULL,
            rules JSON NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            last_used TIMESTAMP,
            usage_count INTEGER DEFAULT 0
        )
    """)

    # 3. Spec-Kits
    await db.execute("""
        CREATE TABLE IF NOT EXISTS spec_kits (
            id TEXT PRIMARY KEY,
            task TEXT NOT NULL,
            skills JSON NOT NULL,
            rules JSON NOT NULL,
            template_id TEXT REFERENCES spec_kit_templates(id),
            workflow_id TEXT REFERENCES workflows(id),
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            auto_saved BOOLEAN DEFAULT 1
        )
    """)

    # 4. Workflow Outputs (Files generated)
    await db.execute("""
        CREATE TABLE IF NOT EXISTS workflow_outputs (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            workflow_id TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
            file_path TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 5. Conversations
    await db.execute("""
        CREATE TABLE IF NOT EXISTS conversations (
            id TEXT PRIMARY KEY,
            title TEXT,
            is_workflow BOOLEAN DEFAULT 0,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    # 6. Messages
    await db.execute("""
        CREATE TABLE IF NOT EXISTS messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            name TEXT,
            content TEXT,
            tool_calls TEXT, -- JSON string
            tool_results TEXT, -- JSON string
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    """)

    logger.info("Checked all database tables.")
