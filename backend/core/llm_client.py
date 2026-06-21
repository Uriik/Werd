"""
WERD LLM Client

Async client for Ollama REST API (OpenAI-compatible endpoint).
Features:
- 3x retry with exponential backoff (2s, 4s, 8s)
- Token counting per request
- Streaming support (SSE)
- Model switching at runtime
"""

import asyncio
import json
import logging
import time
from typing import AsyncGenerator, Optional

import httpx

from backend.core.config import settings

logger = logging.getLogger(__name__)


class OllamaClient:
    """Async client for Ollama local LLM with retry logic."""

    def __init__(
        self,
        model: Optional[str] = None,
        max_retries: Optional[int] = None,
        base_url: Optional[str] = None,
    ):
        self.model = model or settings.ollama_default_model
        self.max_retries = max_retries or settings.ollama_max_retries
        self.base_url = base_url or settings.ollama_host
        self._client: Optional[httpx.AsyncClient] = None
        self._total_tokens_used = 0

    async def _get_client(self) -> httpx.AsyncClient:
        """Lazily create and return the HTTP client."""
        if self._client is None or self._client.is_closed:
            self._client = httpx.AsyncClient(
                base_url=self.base_url,
                timeout=httpx.Timeout(120.0, connect=10.0),
            )
        return self._client

    async def close(self):
        """Close the HTTP client."""
        if self._client and not self._client.is_closed:
            await self._client.aclose()
            self._client = None

    def switch_model(self, model: str):
        """Switch the active model at runtime."""
        logger.info(f"Switching model: {self.model} → {model}")
        self.model = model

    @property
    def total_tokens_used(self) -> int:
        """Total tokens consumed across all requests."""
        return self._total_tokens_used

    async def list_models(self) -> list:
        """List locally available models."""
        try:
            client = await self._get_client()
            response = await client.get("/api/tags")
            response.raise_for_status()
            data = response.json()
            return data.get("models", [])
        except Exception as e:
            logger.error(f"Failed to list Ollama models: {e}")
            return []

    async def pull_model(self, model_name: str):
        """Pull a model and yield progress updates."""
        try:
            client = await self._get_client()
            async with client.stream("POST", "/api/pull", json={"name": model_name, "stream": True}) as response:
                async for line in response.aiter_lines():
                    if line:
                        data = json.loads(line)
                        yield data
        except Exception as e:
            logger.error(f"Failed to pull Ollama model {model_name}: {e}")
            yield {"status": "error", "error": str(e)}

    async def generate(
        self,
        prompt: Optional[str] = None,
        system_prompt: Optional[str] = None,
        max_tokens: int = 2000,
        temperature: float = 0.1,
        tools: Optional[list] = None,
        messages_history: Optional[list] = None,
    ) -> dict:
        """
        Invoke LLM with retry logic.

        Args:
            prompt: User message content (if not using history)
            system_prompt: Optional system message
            max_tokens: Maximum tokens in response
            temperature: Sampling temperature (low = deterministic)
            tools: List of tools
            messages_history: Full list of messages for multi-turn chats

        Returns:
            Generated text, or error message after max retries
        """
        if messages_history is not None:
            messages = messages_history
        else:
            messages = []
            if system_prompt:
                messages.append({"role": "system", "content": system_prompt})
            if prompt:
                messages.append({"role": "user", "content": prompt})

        for attempt in range(1, self.max_retries + 1):
            try:
                client = await self._get_client()
                start_time = time.monotonic()

                payload = {
                    "model": self.model,
                    "messages": messages,
                    "max_tokens": max_tokens,
                    "temperature": temperature,
                    "stream": False,
                }
                
                if tools:
                    payload["tools"] = tools

                response = await client.post(
                    "/v1/chat/completions",
                    json=payload,
                )
                response.raise_for_status()
                data = response.json()

                elapsed = time.monotonic() - start_time

                # Extract content from OpenAI-compat response
                choices = data.get("choices", [])
                if not choices:
                    raise ValueError("LLM returned empty choices")

                message = choices[0].get("message", {})
                content = message.get("content", "")
                tool_calls = message.get("tool_calls", [])
                
                if not content and not tool_calls:
                    raise ValueError("LLM returned empty content and no tools")

                # Fallback: if native tool_calls is empty but content looks like JSON with 'name' and 'arguments'
                if not tool_calls and content and tools:
                    # Try to parse the content as JSON (handling possible markdown blocks)
                    import re
                    json_str = content.strip()
                    # Remove markdown blocks if present
                    if json_str.startswith("```json") and json_str.endswith("```"):
                        json_str = json_str[7:-3].strip()
                    elif json_str.startswith("```") and json_str.endswith("```"):
                        json_str = json_str[3:-3].strip()
                        
                    try:
                        parsed = json.loads(json_str)
                        if isinstance(parsed, dict) and "name" in parsed and "arguments" in parsed:
                            # Valid tool call!
                            tool_calls = [{
                                "id": "call_" + str(int(time.time())),
                                "type": "function",
                                "function": {
                                    "name": parsed["name"],
                                    "arguments": json.dumps(parsed["arguments"]) if isinstance(parsed["arguments"], dict) else parsed["arguments"]
                                }
                            }]
                            # Clear content since we parsed it as a tool call
                            content = ""
                    except json.JSONDecodeError:
                        pass # Not valid JSON, just return it as normal text content

                # Track token usage
                usage = data.get("usage", {})
                tokens = usage.get("total_tokens", 0)
                self._total_tokens_used += tokens

                logger.info(
                    f"LLM response: {tokens} tokens, {elapsed:.2f}s "
                    f"(model={self.model}, attempt={attempt})"
                )

                return {
                    "content": content.strip() if content else "",
                    "tool_calls": tool_calls
                }

            except httpx.HTTPStatusError as e:
                logger.warning(
                    f"[Retry {attempt}/{self.max_retries}] HTTP error: "
                    f"{e.response.status_code} - {e.response.text[:200]}"
                )
            except httpx.ConnectError:
                logger.warning(
                    f"[Retry {attempt}/{self.max_retries}] Cannot connect to Ollama "
                    f"at {self.base_url}. Is Ollama running?"
                )
            except ValueError as e:
                logger.warning(
                    f"[Retry {attempt}/{self.max_retries}] Invalid response: {e}"
                )
            except Exception as e:
                logger.warning(
                    f"[Retry {attempt}/{self.max_retries}] Unexpected error: {e}"
                )

            if attempt < self.max_retries:
                wait_time = 2 ** attempt
                logger.info(f"Retrying in {wait_time}s...")
                await asyncio.sleep(wait_time)

        # Max retries exceeded
        error_msg = (
            f"ERROR: LLM failed after {self.max_retries} attempts. "
            f"Check: 1) Ollama running at {self.base_url}? "
            f"2) Model '{self.model}' downloaded? "
            f"3) GPU VRAM stable? Restart Ollama and try again."
        )
        logger.error(error_msg)
        return error_msg

    async def generate_stream(
        self,
        prompt: str,
        system_prompt: Optional[str] = None,
        max_tokens: int = 2000,
        temperature: float = 0.1,
    ) -> AsyncGenerator[str, None]:
        """
        Stream LLM response token-by-token via SSE.

        Yields chunks of generated text as they arrive.
        """
        messages = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})
        messages.append({"role": "user", "content": prompt})

        client = await self._get_client()

        try:
            async with client.stream(
                "POST",
                "/v1/chat/completions",
                json={
                    "model": self.model,
                    "messages": messages,
                    "max_tokens": max_tokens,
                    "temperature": temperature,
                    "stream": True,
                },
            ) as response:
                response.raise_for_status()

                async for line in response.aiter_lines():
                    if not line or not line.startswith("data: "):
                        continue

                    data_str = line[6:]  # Remove "data: " prefix
                    if data_str.strip() == "[DONE]":
                        break

                    try:
                        data = json.loads(data_str)
                        delta = (
                            data.get("choices", [{}])[0]
                            .get("delta", {})
                            .get("content", "")
                        )
                        if delta:
                            yield delta
                    except json.JSONDecodeError:
                        continue

        except Exception as e:
            logger.error(f"Stream error: {e}")
            yield f"\n\nERROR: Stream failed - {str(e)}"

    async def list_models(self) -> list[dict]:
        """
        List available models from Ollama.

        Returns:
            List of model dicts with name, size, modified_at, etc.
        """
        try:
            client = await self._get_client()
            response = await client.get("/api/tags")
            response.raise_for_status()
            data = response.json()
            return data.get("models", [])
        except Exception as e:
            logger.error(f"Failed to list models: {e}")
            return []

    async def check_health(self) -> dict:
        """Check if Ollama is reachable and return status."""
        try:
            client = await self._get_client()
            response = await client.get("/api/tags")
            response.raise_for_status()
            models = response.json().get("models", [])
            return {
                "status": "healthy",
                "url": self.base_url,
                "active_model": self.model,
                "available_models": len(models),
                "model_names": [m.get("name", "") for m in models],
            }
        except httpx.ConnectError:
            return {
                "status": "unreachable",
                "url": self.base_url,
                "error": "Cannot connect to Ollama. Is it running?",
            }
        except Exception as e:
            return {
                "status": "error",
                "url": self.base_url,
                "error": str(e),
            }
