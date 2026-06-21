"""
WERD Developer Agent

Executes the plan by writing or modifying code.
Outputs updated file contents to the state.
"""

import logging
import json
from backend.core.state import AgentState, FileContent
from backend.core.llm_client import OllamaClient
from backend.core.websocket_manager import ws_manager
from backend.api.tools import WERD_TOOLS

logger = logging.getLogger(__name__)

async def developer_node(state: AgentState) -> dict:
    """
    Developer agent node.
    Reads the Planner's output and writes the actual code.
    Updates the 'files' dictionary in state.
    """
    agent_name = "developer"
    await ws_manager.broadcast_agent_status(agent_name, "started")
    
    spec = state.get("spec", "")
    skill_context = state.get("skill_context", "")
    files = state.get("files", {})
    messages = state.get("messages", [])
    errors = state.get("errors", [])
    
    # Get planner's message
    planner_msg = ""
    for msg in reversed(messages):
        if msg.get("name") == "planner":
            planner_msg = msg.get("content", "")
            break
            
    from backend.core.config import settings
    system_prompt = (
        "You are the Developer Agent for a local IDE. Your job is to implement the code "
        "based on the specification, the planner's plan, and the skill context.\n\n"
        f"The current workspace root is: {settings.workspace_path}\n"
        "You must output YOUR ENTIRE RESPONSE as a single JSON object. Do not include any markdown formatting or code blocks around the JSON.\n"
        "Format:\n"
        "{\n"
        '  "files": {\n'
        '    "path/to/file.py": "FULL_FILE_CONTENT_HERE",\n'
        '    "path/to/another.ts": "FULL_FILE_CONTENT_HERE"\n'
        '  },\n'
        '  "message": "Brief description of what you built"\n'
        "}\n\n"
        "IMPORTANT: You MUST return the FULL file content, not just snippets. The IDE will overwrite the files with your output."
    )
    
    # Include feedback errors if this is a retry (iteration > 0)
    error_context = ""
    if errors:
        error_context = "\n\nPREVIOUS ERRORS TO FIX:\n" + "\n".join(errors)
        
    user_prompt = f"""
    SKILL CONTEXT:
    {skill_context}
    
    PLAN:
    {planner_msg}
    
    SPECIFICATION:
    {spec}
    {error_context}
    """
    
    llm = OllamaClient()
    await ws_manager.broadcast_agent_status(agent_name, "thinking")
    
    response_data = await llm.generate(
        prompt=user_prompt,
        system_prompt=system_prompt,
        max_tokens=4000, # Developer needs more tokens for code
        temperature=0.1,
        tools=WERD_TOOLS
    )
    
    await llm.close()
    
    response = response_data.get("content", "")
    tool_calls = response_data.get("tool_calls", [])
    
    new_files = {}
    dev_msg = "Implemented code changes."
    
    if tool_calls:
        dev_msg = f"Called {len(tool_calls)} tools to explore/modify codebase."
        
        await ws_manager.broadcast_agent_status(agent_name, "completed")
        return {
            "current_agent": agent_name,
            "tool_calls": tool_calls,
            "messages": [{"role": "assistant", "name": agent_name, "content": dev_msg}],
            "tokens_used": llm.total_tokens_used,
            "errors": []
        }
    
    # Try to parse JSON response
    try:
        # Clean up potential markdown formatting around JSON
        cleaned_response = response.strip()
        if cleaned_response.startswith("```json"):
            cleaned_response = cleaned_response[7:]
        if cleaned_response.startswith("```"):
            cleaned_response = cleaned_response[3:]
        if cleaned_response.endswith("```"):
            cleaned_response = cleaned_response[:-3]
            
        data = json.loads(cleaned_response)
        dev_msg = data.get("message", "Generated code files.")
        
        for path, content in data.get("files", {}).items():
            new_files[path] = FileContent(
                path=path,
                content=content,
                status="modified"
            )
            
    except json.JSONDecodeError:
        logger.warning(f"Developer output was not valid JSON. Response length: {len(response)}")
        dev_msg = f"**Developer encountered an error parsing output:**\n{response[:200]}..."
    
    await ws_manager.broadcast_agent_status(agent_name, "completed")
    
    return {
        "current_agent": agent_name,
        "files": new_files,
        "messages": [{"role": "assistant", "name": agent_name, "content": dev_msg}],
        "tokens_used": llm.total_tokens_used,
        # Clear errors after developer has attempted to fix them
        "errors": [] if errors else [] 
    }
