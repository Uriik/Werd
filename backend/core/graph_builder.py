"""
WERD Graph Builder

Constructs the sequential LangGraph pipeline.
Orchestrates Planner -> Developer -> Tester -> Reviewer -> QA.
Integrates SQLiteSaver for checkpoint persistence and HITL interrupts.
"""

import logging
from langgraph.graph import StateGraph, START, END
from langgraph.checkpoint.sqlite.aio import AsyncSqliteSaver

from backend.core.state import AgentState
from backend.core.config import settings
from backend.agents.planner_agent import planner_node
from backend.agents.developer_agent import developer_node
from backend.agents.tester_agent import tester_node
from backend.agents.reviewer_agent import reviewer_node
from backend.agents.orchestrator_agent import orchestrator_node
from backend.agents.tool_agent import tool_node, route_to_tools, route_from_tools

logger = logging.getLogger(__name__)

def build_graph():
    """
    Builds and compiles the StateGraph for the WERD sequential pipeline.
    Uses SqliteSaver for persisting threads (conversations).
    """
    builder = StateGraph(AgentState)

    # 1. Add all nodes
    builder.add_node("planner", planner_node)
    builder.add_node("developer", developer_node)
    builder.add_node("tester", tester_node)
    builder.add_node("reviewer", reviewer_node)
    builder.add_node("orchestrator", orchestrator_node)
    builder.add_node("tools", tool_node)

    # 2. Define standard sequential edges
    builder.add_edge(START, "planner")
    builder.add_edge("planner", "developer")
    
    builder.add_conditional_edges(
        "developer",
        route_to_tools,
        {
            "tools": "tools",
            "tester": "tester"
        }
    )
    
    builder.add_conditional_edges(
        "tester",
        route_to_tools,
        {
            "tools": "tools",
            "reviewer": "reviewer"
        }
    )
    
    builder.add_conditional_edges(
        "tools",
        route_from_tools,
        {
            "developer": "developer",
            "tester": "tester"
        }
    )
    
    builder.add_edge("reviewer", "orchestrator")

    # 3. Conditional edges from orchestrator
    # If approved -> END
    # If rejected -> route back to Developer
    def route_from_orchestrator(state: AgentState):
        status = state.get("approval_status", "pending")
        if status == "approved":
            return END
        elif status == "rejected":
            # Check iteration limit to prevent infinite loops
            if state.get("iteration", 0) >= settings.max_iterations:
                logger.warning("Max iterations reached. Forcing END despite rejection.")
                return END
            return "developer"
        else:
            # Should not happen unless interrupt was bypassed incorrectly
            return END

    builder.add_conditional_edges(
        "orchestrator",
        route_from_orchestrator,
        {
            END: END,
            "developer": "developer"
        }
    )

    # We return the builder instead of a statically compiled graph
    # because AsyncSqliteSaver requires an async context manager
    # which must be instantiated at runtime.
    return builder

# Expose the builder for endpoints to compile dynamically
werd_graph_builder = build_graph()
