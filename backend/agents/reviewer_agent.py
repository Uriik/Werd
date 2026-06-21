"""
WERD Reviewer Agent (Combined with QA)

Acts as a Senior Developer. Reviews the code against the Spec and Skill Context.
If issues are found, appends them to the 'errors' state, which forces a retry loop.
Does not write code directly.
"""

import logging
import json
from backend.core.state import AgentState
from backend.core.llm_client import OllamaClient
from backend.core.websocket_manager import ws_manager

logger = logging.getLogger(__name__)

async def reviewer_node(state: AgentState) -> dict:
    """
    Reviewer agent node.
    Evaluates the current workspace files against constraints.
    """
    agent_name = "reviewer"
    await ws_manager.broadcast_agent_status(agent_name, "started")
    
    spec = state.get("spec", "")
    skill_context = state.get("skill_context", "")
    files = state.get("files", {})
    
    modified_files_context = ""
    if files:
        modified_files_context = "FILES MODIFIED IN THIS WORKFLOW:\n"
        for path, file_obj in files.items():
            if file_obj.get("status") == "modified":
                modified_files_context += f"--- {path} ---\n{file_obj.get('content')}\n\n"
                
    if not modified_files_context:
        # Nothing to review
        await ws_manager.broadcast_agent_status(agent_name, "completed")
        return {
            "current_agent": agent_name,
            "messages": [{"role": "assistant", "name": agent_name, "content": "Reviewer: No code to review."}],
            "errors": []
        }
            
    from backend.core.config import settings
    system_prompt = (
        "You are the Senior Code Reviewer and QA for a local IDE. Your job is to review the code "
        "modifications against the original Specification and the Skill Context (Architecture Rules).\n\n"
        f"The current workspace root is: {settings.workspace_path}\n"
        "You must output YOUR ENTIRE RESPONSE as a single JSON object. Do not include any markdown formatting or code blocks around the JSON.\n"
        "Format:\n"
        "{\n"
        '  "approved": true or false,\n'
        '  "feedback": "Overall summary of the review",\n'
        '  "errors": ["Specific issue 1 to be fixed", "Specific issue 2 to be fixed"]\n'
        "}\n\n"
        "If you find ANY deviation from the Spec, syntax errors, or violations of the Skill Context, set 'approved' to false and list the issues in 'errors'.\n"
        "If the code looks solid, set 'approved' to true and leave 'errors' empty."
    )
    
    user_prompt = f"""
    SKILL CONTEXT (ARCHITECTURE RULES):
    {skill_context}
    
    ORIGINAL SPECIFICATION:
    {spec}
    
    {modified_files_context}
    
    Review the modified files carefully. Are there any bugs, missing requirements, or architecture violations?
    """
    
    llm = OllamaClient()
    await ws_manager.broadcast_agent_status(agent_name, "thinking")
    
    response_data = await llm.generate(
        prompt=user_prompt,
        system_prompt=system_prompt,
        max_tokens=2000, 
        temperature=0.1
    )
    
    await llm.close()
    
    response = response_data.get("content", "")
    
    errors = []
    rev_msg = "Code review completed."
    
    try:
        cleaned_response = response.strip()
        if cleaned_response.startswith("```json"):
            cleaned_response = cleaned_response[7:]
        if cleaned_response.startswith("```"):
            cleaned_response = cleaned_response[3:]
        if cleaned_response.endswith("```"):
            cleaned_response = cleaned_response[:-3]
            
        data = json.loads(cleaned_response)
        approved = data.get("approved", True)
        feedback = data.get("feedback", "")
        errors = data.get("errors", [])
        
        if approved:
            rev_msg = f"**Reviewer Approved:** {feedback}"
        else:
            rev_msg = f"**Reviewer Rejected:** {feedback}\n" + "\n".join([f"- {e}" for e in errors])
            
    except json.JSONDecodeError:
        logger.warning(f"Reviewer output was not valid JSON. Response length: {len(response)}")
        rev_msg = f"**Reviewer encountered an error parsing output:**\n{response[:200]}..."
        errors = ["Reviewer failed to parse its own output. Please check the logs."]
    
    await ws_manager.broadcast_agent_status(agent_name, "completed")
    
    return {
        "current_agent": agent_name,
        "messages": [{"role": "assistant", "name": agent_name, "content": rev_msg}],
        "tokens_used": llm.total_tokens_used,
        "errors": errors
    }
