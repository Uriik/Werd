import json
import logging
from backend.core.state import AgentState, FileContent
from backend.api.tools import WERD_TOOL_CALLABLES
from backend.core.websocket_manager import ws_manager
from langgraph.types import interrupt

logger = logging.getLogger(__name__)

def route_to_tools(state: AgentState) -> str:
    """Routes from an agent based on if tools were called."""
    tool_calls = state.get("tool_calls", [])
    if tool_calls:
        return "tools"
    # Proceed to next node based on current agent
    agent = state.get("current_agent", "developer")
    if agent == "developer":
        return "tester"
    elif agent == "tester":
        return "reviewer"
    return "reviewer"

def route_from_tools(state: AgentState) -> str:
    """Routes from tools back to the agent that called them."""
    return state.get("current_agent", "developer")

async def tool_node(state: AgentState) -> dict:
    """Executes tool calls requested by an agent."""
    agent_name = "tools"
    await ws_manager.broadcast_agent_status(agent_name, "running tools")
    
    tool_calls = state.get("tool_calls", [])
    messages = state.get("messages", [])
    files = state.get("files", {})
    
    responses = []
    
    for tool_call in tool_calls:
        func_name = tool_call.get("function", {}).get("name")
        args_data = tool_call.get("function", {}).get("arguments", {})
        
        if isinstance(args_data, str):
            try:
                args = json.loads(args_data)
            except json.JSONDecodeError:
                args = {}
        else:
            args = args_data
            
        if func_name in WERD_TOOL_CALLABLES:
            func = WERD_TOOL_CALLABLES[func_name]
            try:
                result = func(**args)
            except Exception as e:
                logger.error(f"Error executing tool {func_name}: {e}")
                responses.append({"name": func_name, "result": f"Error: {e}"})
                continue
            
            if func_name == "propose_file_edit":
                # Get thread_id from config
                import contextvars
                # LangGraph usually puts config in context, but for simplicity,
                # let's just use the active thread from state if available, or a generic placeholder.
                # The endpoints.py uses Thread_id. We can get it from state if we store it, 
                # or just use a generic 'default_thread' since we only have one active workflow at a time right now.
                thread_id = state.get("thread_id", "default_thread")
                
                payload = result.copy()
                payload["thread_id"] = thread_id
                
                # Special handling for file edits: pause graph and send to Frontend
                await ws_manager.sio.emit('agent_diff_proposal', payload, namespace='/chat')
                
                # Interrupt the graph and wait for the frontend to resume it
                approval = interrupt({
                    "action": "waitForDiffApproval",
                    "filepath": result["filepath"]
                })
                
                # The frontend resumes with approval={"status": "approved"}
                if approval.get("status") == "approved":
                    responses.append(f"Successfully edited {result['filepath']}")
                    # Update state with the new file content conceptually 
                    # (actual write was done by Electron frontend)
                    files[result['filepath']] = FileContent(
                        path=result['filepath'],
                        content=result['content'],
                        status='modified'
                    )
                else:
                    responses.append(f"Edit to {result['filepath']} was REJECTED by user.")
            else:
                responses.append(f"Tool {func_name} result:\n{result}")
        else:
            responses.append(f"Unknown tool: {func_name}")
            
    # Add tool responses to messages
    tool_message = {
        "role": "tool",
        "name": "tools",
        "content": "",
        "tool_calls": tool_calls,
        "tool_results": [{"result": r} for r in responses]
    }
    
    # Broadcast to frontend
    await ws_manager.sio.emit('agent_chat_message', tool_message, namespace='/chat')
    
    await ws_manager.broadcast_agent_status(agent_name, "completed")
    
    return {
        "messages": [tool_message],
        "tool_calls": [], # Clear tool calls so we don't loop
        "files": files
    }
