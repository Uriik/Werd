"""
WERD Smart Streamer

Filters and formats agent outputs to avoid overwhelming the frontend
and to save tokens. Only broadcasts meaningful milestones or errors.
"""

import logging
from backend.core.websocket_manager import ws_manager

logger = logging.getLogger(__name__)


class SmartStreamer:
    """Intelligently streams output to the frontend."""
    
    def __init__(self):
        self.milestones = [
            "Analyzed specification",
            "Identified relevant skills",
            "Generated file plan",
            "Wrote boilerplate",
            "Implemented core logic",
            "Running tests",
            "Performing static analysis",
            "Reviewing architecture rules"
        ]

    async def stream_agent_thought(self, agent_name: str, thought_text: str):
        """
        Instead of streaming every single token (which is expensive and noisy),
        we check if the thought text contains key milestones and only emit those.
        """
        # In a real implementation, this would use a heuristic or smaller local model
        # to classify the chunk. For now, we use simple keyword matching.
        
        for milestone in self.milestones:
            if milestone.lower() in thought_text.lower():
                await ws_manager.broadcast_agent_status(
                    agent_name, 
                    "milestone", 
                    {"milestone": milestone}
                )
                break
                
    async def format_error_summary(self, errors: list[str]) -> str:
        """Format a list of raw errors into a concise summary."""
        if not errors:
            return ""
            
        summary = "### Feedback Summary\n\n"
        for i, error in enumerate(errors, 1):
            # Truncate extremely long stack traces
            if len(error) > 500:
                error = error[:500] + "...\n(stack trace truncated)"
            summary += f"{i}. {error}\n"
            
        return summary

# Singleton streamer
smart_streamer = SmartStreamer()
