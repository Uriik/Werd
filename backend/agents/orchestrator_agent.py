"""
WERD Orchestrator Agent

Controls the feedback loop and handles Human-In-The-Loop (HITL) interactions.
Surfaces the current state to the user and waits for approval/rejection.
Persists side effects (saving files) ONLY after approval (idempotency rule).
"""

import logging
from langgraph.types import interrupt
from backend.core.state import AgentState
from backend.core.websocket_manager import ws_manager

logger = logging.getLogger(__name__)

async def orchestrator_node(state: AgentState) -> dict:
    """
    Orchestrator agent node.
    Evaluates errors from previous agents. If there are errors and we haven't
    reached the iteration limit, auto-rejects back to developer.
    Otherwise, pauses execution via interrupt() to ask the user.
    """
    agent_name = "orchestrator"
    await ws_manager.broadcast_agent_status(agent_name, "started")
    
    errors = state.get("errors", [])
    iteration = state.get("iteration", 0)
    files = state.get("files", {})
    
    # 1. Auto-Routing (if errors exist and iterations left)
    if errors and iteration < 3:
        logger.info(f"Auto-routing back to Developer due to {len(errors)} errors (Iteration {iteration}/3)")
        await ws_manager.broadcast_agent_status(agent_name, "completed", {"action": "auto-retry"})
        return {
            "current_agent": agent_name,
            "iteration": iteration + 1,
            "approval_status": "rejected" # Will trigger conditional edge back to developer
        }
        
    # 1.5. Auto-Approve if nothing to review (No files changed)
    if not files and not errors:
        logger.info("No files modified and no errors found. Auto-approving workflow.")
        await ws_manager.broadcast_agent_status(agent_name, "completed")
        return {
            "current_agent": agent_name,
            "approval_status": "approved",
            "messages": [{"role": "assistant", "name": agent_name, "content": "Orchestrator: Workflow finished (No changes made)."}]
        }
        
    # 2. Human-in-the-loop: Pause execution and wait for user
    await ws_manager.broadcast_agent_status(agent_name, "waiting_for_user")
    
    # interrupt() surfaces this payload to the frontend and pauses the graph.
    # The node will restart from the beginning when resumed via Command(resume=...)
    human_decision = interrupt({
        "action": "Please review the generated files.",
        "files_changed": list(files.keys()),
        "iteration": iteration,
        "errors": errors
    })
    
    # --- AFTER INTERRUPT (Resume Phase) ---
    # The following code only runs after the human provides a decision.
    
    status = human_decision.get("status", "pending")
    feedback = human_decision.get("feedback", "")
    
    await ws_manager.broadcast_agent_status(agent_name, "resumed")
    
    # 3. Idempotent Side Effects
    # We only save files to disk AFTER human approval to prevent duplicates/partial saves 
    # during graph re-execution.
    if status == "approved":
        await _save_files_to_disk(files)
        msg = "User approved the changes. Files saved to disk."
    else:
        msg = f"User rejected the changes. Feedback: {feedback}"
        
        # If human added feedback, append it as an error to guide the developer
        if feedback:
            errors.append(f"HUMAN FEEDBACK: {feedback}")

    await ws_manager.broadcast_agent_status(agent_name, "completed")
    
    return {
        "current_agent": agent_name,
        "approval_status": status,
        "human_feedback": feedback,
        "errors": errors,
        "iteration": iteration + 1 if status == "rejected" else iteration,
        "messages": [{"role": "user", "name": "human", "content": msg}]
    }

async def _save_files_to_disk(files: dict):
    """Save modified files to the workspace."""
    import aiofiles
    import os
    from backend.core.config import settings
    
    workspace_dir = settings.workspace_path
    
    for path, file_content in files.items():
        if file_content.get("status") == "modified":
            full_path = os.path.join(workspace_dir, path)
            os.makedirs(os.path.dirname(full_path), exist_ok=True)
            
            async with aiofiles.open(full_path, "w", encoding="utf-8") as f:
                await f.write(file_content.get("content", ""))
                
            logger.info(f"Saved file to disk: {full_path}")
