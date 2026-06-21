"""
WERD Planner Agent

First node in the graph. Breaks down the user specification into a concrete
implementation plan, determining which files to create/modify.
"""

import logging
import json
from backend.core.state import AgentState
from backend.core.llm_client import OllamaClient
from backend.core.websocket_manager import ws_manager
from backend.core.rag_engine import rag_engine

logger = logging.getLogger(__name__)

async def planner_node(state: AgentState) -> dict:
    """
    Planner agent node.
    Reads spec and context, outputs a JSON plan of files to modify.
    """
    agent_name = "planner"
    await ws_manager.broadcast_agent_status(agent_name, "started")
    
    spec = state.get("spec", "")
    task_type = state.get("task_type", "feature")
    skill_context = state.get("skill_context", "")
    files = state.get("files", {})
    
    # RAG Context is already injected via endpoints.py into state["skill_context"]
    
    # Prepare prompt
    from backend.core.config import settings
    system_prompt = (
        "You are the Planner Agent for a local IDE. Your job is to analyze the user's "
        "specification and the current workspace files, then output a concrete list "
        "of files that need to be created or modified to fulfill the request.\n\n"
        f"The current workspace root is: {settings.workspace_path}\n"
        "You must follow the provided SKILL CONTEXT and architectural rules strictly.\n\n"
        "Output ONLY valid JSON in this format:\n"
        "{\n"
        '  "files_to_modify": ["path/to/file1.py", "path/to/file2.ts"],\n'
        '  "rationale": "Brief explanation of why these files are targeted."\n'
        "}"
    )
    
    user_prompt = f"""
    TASK TYPE: {task_type}
    
    SKILL CONTEXT:
    {skill_context}
    
    CURRENT WORKSPACE FILES:
    {list(files.keys()) if files else "Empty workspace"}
    
    SPECIFICATION:
    {spec}
    """
    
    llm = OllamaClient()
    await ws_manager.broadcast_agent_status(agent_name, "thinking")
    
    response_dict = await llm.generate(
        prompt=user_prompt,
        system_prompt=system_prompt,
        max_tokens=1000,
        temperature=0.2
    )
    
    await llm.close()
    
    # Extract string content
    response_content = response_dict.get("content", "")
    
    # Try to parse JSON response
    try:
        # Simple extraction in case LLM wraps in markdown code blocks
        if "```json" in response_content:
            response_content = response_content.split("```json")[1].split("```")[0].strip()
        elif "```" in response_content:
            response_content = response_content.split("```")[1].split("```")[0].strip()
            
        plan_data = json.loads(response_content)
        rationale = plan_data.get("rationale", "")
        files_to_modify = plan_data.get("files_to_modify", [])
        
        message = f"**Planner Plan:** {rationale}\n\n**Target Files:** {', '.join(files_to_modify)}"
        
    except json.JSONDecodeError:
        logger.warning(f"Planner output was not valid JSON: {response}")
        message = f"**Planner Response:**\n{response}"
    
    await ws_manager.broadcast_agent_status(agent_name, "completed")
    
    return {
        "current_agent": agent_name,
        "messages": [{"role": "assistant", "name": agent_name, "content": message}],
        "tokens_used": llm.total_tokens_used,
        "iteration": state.get("iteration", 0) # Initialize if missing
    }
