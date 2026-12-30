"""LLM 网关：PydanticAI + Anthropic 兼容端点（DeepSeek/GLM），结构化输出。"""
import json
from collections.abc import AsyncIterator

from pydantic import BaseModel


class AiTurnOut(BaseModel):
    reply: str = ""
    make_proposal: bool = False
    proposal_summary: str = ""
    ops: list[dict] = []
    system_fields: dict = {}
    create_system: bool = False
    delete_system: bool = False


class PydanticLlmGateway:
    """application.ai.LlmGateway 端口的实现。测试用 Stub 替换，不走真实网络。"""

    def __init__(self, *, base_url: str, api_key: str, model_name: str):
        from pydantic_ai import Agent
        from pydantic_ai.models.anthropic import AnthropicModel
        from pydantic_ai.providers.anthropic import AnthropicProvider

        self._base_url = base_url
        self._api_key = api_key
        self._default_model = model_name
        self._agents = {}

    def _agent_for(self, model: str | None):
        from pydantic_ai import Agent
        from pydantic_ai.models.anthropic import AnthropicModel
        from pydantic_ai.providers.anthropic import AnthropicProvider

        name = model or self._default_model
        if name not in self._agents:
            self._agents[name] = Agent(
                AnthropicModel(name, provider=AnthropicProvider(
                    base_url=self._base_url, api_key=self._api_key)),
                output_type=AiTurnOut,
            )
        return self._agents[name]

    def complete(self, *, system_prompt: str, user_prompt: str, model: str | None = None) -> dict:
        result = self._agent_for(model).run_sync(user_prompt, instructions=system_prompt)
        return json.loads(result.output.model_dump_json())

    async def stream(self, *, system_prompt: str, user_prompt: str,
                     model: str | None = None) -> AsyncIterator[dict]:
        """流式输出：先发 reply 的增量，最后发完整结构化 turn。"""
        async with self._agent_for(model).run_stream(user_prompt, instructions=system_prompt) as result:
            last = ""
            async for partial in result.stream_output():
                reply = str(getattr(partial, "reply", "") or "")
                if reply.startswith(last):
                    delta = reply[len(last):]
                    if delta:
                        yield {"type": "delta", "text": delta}
                elif reply:
                    # 少数模型会重写前缀；保守地发新增部分，避免把整段重复渲染。
                    yield {"type": "delta", "text": reply[len(last):] if reply.startswith(last) else reply}
                last = reply
            final = await result.get_output()
            yield {"type": "final", "turn": json.loads(final.model_dump_json())}


class UnconfiguredLlmGateway:
    """未配置密钥时的占位实现：任何调用都明确失败，绝不静默编造。"""

    def complete(self, *, system_prompt: str, user_prompt: str, model: str | None = None) -> dict:
        raise RuntimeError("LLM_API_KEY 未配置：请在 .env 中设置 PLATFORM_LLM_API_KEY")

    async def stream(self, *, system_prompt: str, user_prompt: str, model: str | None = None) -> AsyncIterator[dict]:
        raise RuntimeError("LLM_API_KEY 未配置：请在 .env 中设置 PLATFORM_LLM_API_KEY")
        yield  # pragma: no cover
