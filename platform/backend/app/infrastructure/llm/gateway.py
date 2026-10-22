"""LLM 网关：PydanticAI + Anthropic 兼容端点（DeepSeek/GLM），结构化输出。"""
import json

from pydantic import BaseModel


class AiTurnOut(BaseModel):
    reply: str = ""
    make_proposal: bool = False
    proposal_summary: str = ""
    ops: list[dict] = []
    system_fields: dict = {}


class PydanticLlmGateway:
    """application.ai.LlmGateway 端口的实现。测试用 Stub 替换，不走真实网络。"""

    def __init__(self, *, base_url: str, api_key: str, model_name: str):
        from pydantic_ai import Agent
        from pydantic_ai.models.anthropic import AnthropicModel
        from pydantic_ai.providers.anthropic import AnthropicProvider

        self._agent = Agent(
            AnthropicModel(
                model_name,
                provider=AnthropicProvider(base_url=base_url, api_key=api_key),
            ),
            output_type=AiTurnOut,
        )

    def complete(self, *, system_prompt: str, user_prompt: str) -> dict:
        result = self._agent.run_sync(user_prompt, instructions=system_prompt)
        return json.loads(result.output.model_dump_json())


class UnconfiguredLlmGateway:
    """未配置密钥时的占位实现：任何调用都明确失败，绝不静默编造。"""

    def complete(self, *, system_prompt: str, user_prompt: str) -> dict:
        raise RuntimeError("LLM_API_KEY 未配置：请在 .env 中设置 PLATFORM_LLM_API_KEY")
