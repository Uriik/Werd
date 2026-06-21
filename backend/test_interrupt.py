import asyncio
from langgraph.graph import StateGraph, START, END
from langgraph.types import interrupt
from typing import TypedDict

class State(TypedDict):
    x: str

def my_node(state: State):
    val = interrupt({"msg": "hello"})
    return {"x": val}

async def main():
    builder = StateGraph(State)
    builder.add_node("n", my_node)
    builder.add_edge(START, "n")
    builder.add_edge("n", END)
    
    from langgraph.checkpoint.memory import MemorySaver
    checkpointer = MemorySaver()
    graph = builder.compile(checkpointer=checkpointer)
    
    config = {"configurable": {"thread_id": "1"}}
    async for output in graph.astream({"x": "start"}, config, stream_mode="updates"):
        print("ASTREAM YIELD:", output)
        
    print("DONE")

asyncio.run(main())
