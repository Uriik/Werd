"""
WERD API Endpoints

FastAPI routes for triggering workflows, managing specs, and listing skills.
"""

import uuid
from typing import List, Optional
from fastapi import APIRouter, HTTPException, Depends
from pydantic import BaseModel
from langgraph.types import Command

from backend.db.models import WorkflowCreate
from backend.core.graph_builder import werd_graph_builder
from backend.core.config import settings
from backend.core.vault_indexer import vault_indexer
from backend.core.llm_client import OllamaClient
from backend.core.websocket_manager import ws_manager
import time
import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/v1")

@router.get("/conversations")
async def list_conversations():
    """List all conversations."""
    from backend.db.database import db
    query = "SELECT id, title, is_workflow, created_at, updated_at FROM conversations ORDER BY updated_at DESC LIMIT 50"
    conversations = await db.fetch_all(query)
    return {"conversations": conversations}

@router.get("/conversations/{conversation_id}/messages")
async def get_conversation_messages(conversation_id: str):
    """Get all messages for a specific conversation."""
    from backend.db.database import db
    # Verify conversation exists
    conv = await db.fetch_one("SELECT id FROM conversations WHERE id = ?", (conversation_id,))
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
        
    query = "SELECT id, role, name, content, tool_calls, tool_results, created_at FROM messages WHERE conversation_id = ? ORDER BY created_at ASC"
    messages = await db.fetch_all(query, (conversation_id,))
    
    # Parse JSON strings
    import json
    for msg in messages:
        if msg.get("tool_calls"):
            try: msg["tool_calls"] = json.loads(msg["tool_calls"])
            except: msg["tool_calls"] = []
        else:
            msg["tool_calls"] = []
            
        if msg.get("tool_results"):
            try: msg["tool_results"] = json.loads(msg["tool_results"])
            except: msg["tool_results"] = []
        else:
            msg["tool_results"] = []
            
    return {"messages": messages}

@router.delete("/conversations/{conversation_id}")
async def delete_conversation(conversation_id: str):
    """Delete a conversation and its messages."""
    from backend.db.database import db
    await db.execute("DELETE FROM conversations WHERE id = ?", (conversation_id,))
    return {"status": "deleted", "id": conversation_id}


@router.post("/workflows")
async def create_workflow(workflow: WorkflowCreate):
    """
    Start a new workflow.
    Initializes the state and kicks off the planner.
    """
    if workflow.workspace_path:
        settings.workspace_path = workflow.workspace_path
        from backend.core.file_watcher import file_watcher
        file_watcher.update_workspace(workflow.workspace_path)
        
    thread_id = workflow.conversation_id
    if not thread_id:
        thread_id = str(uuid.uuid4())
        # Setup conversation
        from backend.db.database import db
        title = workflow.spec[:30] + "..." if len(workflow.spec) > 30 else workflow.spec
        await db.execute(
            "INSERT INTO conversations (id, title, is_workflow) VALUES (?, ?, ?)",
            (thread_id, title, True)
        )
    else:
        from backend.db.database import db
        await db.execute("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (thread_id,))
        
    config = {"configurable": {"thread_id": thread_id}}
    
    # Query RAG Engine for context
    from backend.core.rag_engine import rag_engine
    query = f"Task: {workflow.task_type} | Lang: {workflow.target_language} | Spec: {workflow.spec}"
    results = await rag_engine.search_context(query, limit=5)
    
    context_str = "No specific skills context found."
    docs = []
    if results:
        docs = [f"--- Chunk from {r.get('skill_name', 'Unknown')} ---\n{r.get('content', '')}" for r in results]
        context_str = "\n\n".join(docs)
    
    initial_state = {
        "spec": workflow.spec,
        "task_type": workflow.task_type,
        "target_language": workflow.target_language,
        "max_iterations": workflow.max_iterations,
        "messages": [],
        "files": {},
        "current_agent": "system",
        "iteration": 0,
        "errors": [],
        "tokens_used": 0,
        "skill_context": context_str
    }
    
    # Emit a system chat message to show the RAG context
    from backend.core.websocket_manager import ws_manager
    if docs:
        rag_info = f"**RAG Engine:** Found {len(docs)} relevant skill chunks in the Obsidian Vault. Injecting context into the Planner Agent."
    else:
        rag_info = "**RAG Engine:** No specific skills found in the Obsidian Vault for this task."
        
    # Save system message to DB
    from backend.db.database import db
    import json
    await db.execute(
        "INSERT INTO messages (conversation_id, role, name, content, tool_calls, tool_results) VALUES (?, ?, ?, ?, ?, ?)",
        (thread_id, "assistant", "System", rag_info, "[]", "[]")
    )
    
    await ws_manager.emit("agent_chat_message", {
        "role": "assistant",
        "name": "System",
        "content": rag_info
    }, namespace="/chat")
    
    # We run the workflow graph in the background and stream updates to the UI
    import asyncio
    asyncio.create_task(run_workflow_background(initial_state, config))
        
    return {"thread_id": thread_id, "status": "started"}

async def run_workflow_background(state, config):
    """Background task to run the graph and stream events to Socket.IO."""
    from backend.core.websocket_manager import ws_manager
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
    
    db_path = str(settings.resolved_sqlite_path)
    
    try:
        # Compile graph with a persistent checkpointer scoped to this task
        async with AsyncSqliteSaver.from_conn_string(db_path) as checkpointer:
            graph = werd_graph_builder.compile(checkpointer=checkpointer)
            
            # stream_mode="updates" yields the state returned by each node
            async for output in graph.astream(state, config, stream_mode="updates"):
                for node_name, state_update in output.items():
                    
                    # Check for interrupts
                    if node_name == "__interrupt__":
                        await ws_manager.broadcast_agent_status(
                            "orchestrator", "waiting_for_user", 
                            data={"interrupt_data": state_update[0].value}
                        )
                        continue

                    if "messages" in state_update and state_update["messages"]:
                        last_msg = state_update["messages"][-1]
                        msg_dict = last_msg if isinstance(last_msg, dict) else last_msg.dict()
                        
                        # Save to DB
                        from backend.db.database import db
                        import json
                        await db.execute(
                            "INSERT INTO messages (conversation_id, role, name, content, tool_calls, tool_results) VALUES (?, ?, ?, ?, ?, ?)",
                            (
                                config["configurable"]["thread_id"],
                                msg_dict.get("role", "assistant"),
                                msg_dict.get("name", node_name),
                                msg_dict.get("content", ""),
                                json.dumps(msg_dict.get("tool_calls", [])),
                                json.dumps(msg_dict.get("tool_results", []))
                            )
                        )
                        
                        await ws_manager.emit(
                            "agent_chat_message", 
                            {
                                "role": msg_dict.get("role", "assistant"),
                                "name": msg_dict.get("name", node_name),
                                "content": msg_dict.get("content", ""),
                                "tool_calls": msg_dict.get("tool_calls", []),
                                "tool_results": msg_dict.get("tool_results", []),
                                "tokens_used": state_update.get("tokens_used", 0)
                            },
                            namespace="/chat"
                        )
            
            # When loop finishes, check if we hit END or interrupt
            state_snap = await graph.aget_state(config)
            if state_snap.next:
                # We are paused (interrupted)
                pass
            else:
                # Workflow complete
                await ws_manager.broadcast_agent_status("system", "workflow_complete")
            
    except Exception as e:
        logger.error(f"Error in background workflow task: {e}")
        await ws_manager.broadcast_agent_status("system", "error", {"error": str(e)})


@router.post("/workflows/{thread_id}/resume")
async def resume_workflow(thread_id: str, status: str, feedback: Optional[str] = ""):
    """
    Resume a paused workflow after human review.
    status: "approved" or "rejected"
    """
    config = {"configurable": {"thread_id": thread_id}}
    
    from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver
    
    # Verify graph is actually interrupted
    db_path = str(settings.resolved_sqlite_path)
    async with AsyncSqliteSaver.from_conn_string(db_path) as checkpointer:
        graph = werd_graph_builder.compile(checkpointer=checkpointer)
        state_snap = await graph.aget_state(config)
        
        if not state_snap.next:
            return {"thread_id": thread_id, "status": "ignored", "detail": "Not waiting for input or not a workflow"}
        
    # The orchestrator agent calls interrupt(). We resume it by sending a Command.
    resume_payload = {
        "status": status,
        "feedback": feedback
    }
    
    from langgraph.types import Command
    import asyncio
    asyncio.create_task(run_workflow_background(Command(resume=resume_payload), config))
    
    return {"thread_id": thread_id, "status": "resumed"}


@router.get("/skills")
async def list_skills():
    """List all skills discovered in the Obsidian Vault."""
    skills = vault_indexer.skills
    return {
        "total": len(skills),
        "skills": [s.to_dict() for s in skills.values()]
    }


@router.post("/skills/sync")
async def sync_skills():
    """Force re-index of all skills into ChromaDB."""
    from backend.core.skill_manager import skill_manager
    count = await skill_manager.sync_all_skills()
    return {"status": "success", "synced_count": count}


class VaultPathRequest(BaseModel):
    path: str

@router.post("/vault/set-path")
async def set_vault_path(request: VaultPathRequest):
    """Update the Obsidian vault path and re-index skills."""
    from pathlib import Path
    
    # Validate that it is an Obsidian vault
    vault_path = Path(request.path)
    if not vault_path.exists() or not vault_path.is_dir():
        raise HTTPException(status_code=400, detail=f"Path does not exist: {request.path}")
        
    if not (vault_path / ".obsidian").exists():
        raise HTTPException(status_code=400, detail=f"The selected folder is not an Obsidian Vault (missing .obsidian directory): {request.path}")
    
    # Update settings
    settings.vault_path = request.path
    settings.save_global_settings()
    
    # Re-discover skills with new path
    vault_indexer.vault_base = vault_path
    skills = vault_indexer.discover_skills()
    
    # Re-index into ChromaDB
    from backend.core.skill_manager import skill_manager
    count = await skill_manager.sync_all_skills()
    
    return {
        "status": "success",
        "vault_path": request.path,
        "skills_discovered": len(skills),
        "skills_indexed": count
    }


@router.get("/models")
async def get_models():
    """List all available models in local Ollama."""
    llm = OllamaClient()
    models = await llm.list_models()
    return {"models": models}


class ModelPullRequest(BaseModel):
    name: str

@router.post("/models/pull")
async def pull_model(request: ModelPullRequest):
    """Trigger a model download in the background and stream progress via WS."""
    import asyncio
    
    async def _pull_task():
        llm = OllamaClient()
        async for progress in llm.pull_model(request.name):
            # Broadcast to a global 'system' room or directly to chat namespace
            await ws_manager.sio.emit('model_progress', progress, namespace='/chat')
            
class ChatRequest(BaseModel):
    message: str
    target_agent: str
    model: str
    conversation_id: Optional[str] = None
    workspace_path: Optional[str] = None

@router.post("/chat")
async def chat(request: ChatRequest):
    """Simple chat endpoint outside of workflow for direct questions."""
    start_time = time.time()
    
    # Update global workspace path if provided
    if request.workspace_path:
        settings.workspace_path = request.workspace_path
        from backend.core.file_watcher import file_watcher
        file_watcher.update_workspace(request.workspace_path)
    
    # Initialize LLM client with the requested model
    llm = OllamaClient(model=request.model)
    
    from backend.db.database import db
    import uuid
    import json
    
    # Setup conversation
    conversation_id = request.conversation_id
    if not conversation_id:
        conversation_id = str(uuid.uuid4())
        # Truncate message for title
        title = request.message[:30] + "..." if len(request.message) > 30 else request.message
        await db.execute(
            "INSERT INTO conversations (id, title, is_workflow) VALUES (?, ?, ?)",
            (conversation_id, title, False)
        )
    else:
        # Update updated_at
        await db.execute("UPDATE conversations SET updated_at = CURRENT_TIMESTAMP WHERE id = ?", (conversation_id,))
        
    # Save user message
    await db.execute(
        "INSERT INTO messages (conversation_id, role, name, content, tool_calls, tool_results) VALUES (?, ?, ?, ?, ?, ?)",
        (conversation_id, "user", "Human", request.message, "[]", "[]")
    )
    
    from backend.api.tools import WERD_TOOLS, WERD_TOOL_CALLABLES
    
    agent_tools = WERD_TOOLS
    if request.target_agent == "Ask":
        system_prompt = f"You are the Ask agent in WERD - a Local LLM IDE. Answer concisely. You have tools available to read files and explore the workspace, but you CANNOT modify files. The current workspace root is {settings.workspace_path}."
        allowed_tools = {"view_file", "list_dir", "get_file_info", "search_in_files"}
        agent_tools = [t for t in WERD_TOOLS if t["function"]["name"] in allowed_tools]
    else:
        system_prompt = f"You are the {request.target_agent} in WERD - a Local LLM IDE. Answer concisely. You have tools available to modify files. Use them if asked to create, edit, or delete files. The current workspace root is {settings.workspace_path}. Always create or edit files within this workspace."

    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": request.message}
    ]
    
    all_tool_calls = []
    all_tool_results = []
    final_response = ""
    
    try:
        # Loop for tool execution (max 3 turns)
        for iteration in range(3):
            response = await llm.generate(
                messages_history=messages,
                max_tokens=2000,
                temperature=0.7,
                tools=agent_tools
            )
            
            if isinstance(response, str):
                # LLM failed and returned an error string
                content = response
                tool_calls = []
                final_response = content
                break
                
            content = response.get("content", "")
            tool_calls = response.get("tool_calls", [])
            
            if content:
                final_response = content
                
            if not tool_calls and content:
                # Fallback: attempt to parse tool calls from raw JSON in content
                import re
                try:
                    # Sometimes models output an array of objects
                    if content.strip().startswith('['):
                        parsed_list = json.loads(content.strip())
                        if isinstance(parsed_list, list):
                            for p in parsed_list:
                                if isinstance(p, dict) and "name" in p and "arguments" in p:
                                    tool_calls.append({"function": p})
                    else:
                        # Find all { "name": ..., "arguments": ... } blocks
                        matches = re.finditer(r'\{\s*"name"\s*:.*?\s*"arguments"\s*:.*?', content, re.DOTALL)
                        for match in matches:
                            # Try to extract the JSON object starting at this match
                            start_idx = match.start()
                            brace_count = 0
                            in_string = False
                            escape = False
                            for i in range(start_idx, len(content)):
                                char = content[i]
                                if escape:
                                    escape = False
                                elif char == '\\':
                                    escape = True
                                elif char == '"':
                                    in_string = not in_string
                                elif not in_string:
                                    if char == '{':
                                        brace_count += 1
                                    elif char == '}':
                                        brace_count -= 1
                                        if brace_count == 0:
                                            # We found the end of the JSON object
                                            try:
                                                parsed = json.loads(content[start_idx:i+1])
                                                if "name" in parsed and "arguments" in parsed:
                                                    tool_calls.append({"function": parsed})
                                            except json.JSONDecodeError:
                                                pass
                                            break
                except Exception as e:
                    print("Error parsing fallback tool calls:", e)
                    
            if not tool_calls:
                break
                
            all_tool_calls.extend(tool_calls)
            
            # Add assistant message with tool calls to history
            messages.append({"role": "assistant", "content": content, "tool_calls": tool_calls})
            
            # Execute tools
            for tc in tool_calls:
                print("DEBUG tc:", repr(tc))
                if isinstance(tc, str):
                    # If tc is somehow a string, try to parse it
                    try:
                        tc = json.loads(tc)
                    except json.JSONDecodeError:
                        print("Failed to parse tc string")
                        continue
                
                func_name = tc.get("function", {}).get("name") if isinstance(tc, dict) else None
                args_data = tc.get("function", {}).get("arguments", {}) if isinstance(tc, dict) else {}
                
                if isinstance(args_data, str):
                    try:
                        args = json.loads(args_data)
                    except json.JSONDecodeError:
                        args = {}
                else:
                    args = args_data
                    
                res_str = f"Error: Tool {func_name} unknown"
                if func_name in WERD_TOOL_CALLABLES:
                    func = WERD_TOOL_CALLABLES[func_name]
                    try:
                        result = func(**args)
                        res_str = str(result)
                        
                        # If propose_file_edit, emit diff proposal to UI
                        if func_name == "propose_file_edit":
                            from backend.core.websocket_manager import ws_manager
                            payload = result.copy()
                            payload["thread_id"] = conversation_id
                            await ws_manager.sio.emit('agent_diff_proposal', payload, namespace='/chat')
                            
                    except Exception as e:
                        logger.error(f"Error executing tool {func_name}: {e}")
                        res_str = f"Error: {e}"
                        
                all_tool_results.append({"name": func_name, "result": res_str})
                messages.append({"role": "tool", "name": func_name, "content": res_str})
        
        elapsed_ms = int((time.time() - start_time) * 1000)
        
        if not final_response and all_tool_calls:
            final_response = "Executed requested tools."
            
        # Save assistant message
        await db.execute(
            "INSERT INTO messages (conversation_id, role, name, content, tool_calls, tool_results) VALUES (?, ?, ?, ?, ?, ?)",
            (conversation_id, "assistant", request.target_agent, final_response, json.dumps(all_tool_calls), json.dumps(all_tool_results))
        )
            
        return {
            "response": final_response,
            "time_ms": elapsed_ms,
            "target_agent": request.target_agent,
            "tokens_used": llm.total_tokens_used,
            "tool_calls": all_tool_calls,
            "tool_results": all_tool_results,
            "conversation_id": conversation_id
        }
    except Exception as e:
        logger.error(f"Error in chat endpoint: {e}")
        raise HTTPException(status_code=500, detail=str(e))
