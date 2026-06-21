import asyncio
from backend.core.graph_builder import build_graph
from langgraph.checkpoint.memory import MemorySaver

async def main():
    graph = build_graph().compile(checkpointer=MemorySaver())
    config = {"configurable": {"thread_id": "test_123"}}
    
    state = {
        "spec": "Add a console.log to main.js",
        "task_type": "feature",
        "skill_context": "None",
        "messages": [],
        "tool_calls": [],
        "files": {},
        "current_agent": "planner",
        "iteration": 0,
        "errors": [],
        "tokens_used": 0
    }
    
    print("STARTING GRAPH")
    try:
        async for output in graph.astream(state, config, stream_mode="updates"):
            for node, update in output.items():
                print(f"--- {node} ---")
                print(update)
    except Exception as e:
        print(f"CRASH: {e}")
        import traceback
        traceback.print_exc()
        
    print("FINISHED GRAPH")

if __name__ == "__main__":
    asyncio.run(main())
