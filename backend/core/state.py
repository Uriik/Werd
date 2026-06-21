"""
WERD LangGraph State

Defines the TypedDict that acts as the shared state across all agents
in the sequential pipeline.
"""

import operator
from typing import Annotated, Any, Dict, List, Optional, TypedDict


class FileContent(TypedDict):
    """Represents a file in the workspace."""
    path: str
    content: str
    status: str  # e.g., "new", "modified", "unmodified"


def merge_files(existing: Dict[str, FileContent], new: Dict[str, FileContent]) -> Dict[str, FileContent]:
    """Reducer for the files dictionary."""
    if not existing:
        return new or {}
    if not new:
        return existing
    
    merged = existing.copy()
    merged.update(new)
    return merged


class AgentState(TypedDict):
    """
    State object passed between LangGraph nodes.
    Reducers (like operator.add) are used for Annotated fields.
    """
    
    # --- Input & Context ---
    spec: str                        # The initial user specification
    task_type: str                   # 'feature', 'refactor', 'bugfix'
    skill_context: str               # RAG-injected skills and rules
    
    # --- Execution History ---
    # Annotated with operator.add so new messages append instead of overwrite
    messages: Annotated[list[Dict[str, Any]], operator.add]
    tool_calls: Annotated[list, operator.add]
    
    # --- Workspace State ---
    # Dictionary mapping file path to FileContent
    files: Annotated[Dict[str, FileContent], merge_files]
    
    # --- Control Flow ---
    current_agent: str               # e.g., 'planner', 'developer'
    iteration: int                   # Feedback loop iteration counter (max 3)
    
    # --- Feedback Loop ---
    # Annotated with operator.add to accumulate test/review feedback
    errors: Annotated[list[str], operator.add]
    
    # --- Interruption State ---
    # Used for Human-In-The-Loop interrupts
    approval_status: Optional[str]   # 'approved', 'rejected', 'pending'
    human_feedback: Optional[str]
    
    # --- Metrics ---
    tokens_used: int                 # Running total of LLM tokens for this workflow
