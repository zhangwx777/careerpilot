"""支持的 API 格式和统一调用参数。模型连接配置只来自网页数据库。

按 API 格式区分，而非厂商：
- ``openai-chat``      OpenAI Chat Completions 及其兼容网关（DeepSeek/Qwen/多数中转站）
- ``openai-responses`` OpenAI Responses API（另一套调用路径）
- ``anthropic``        Anthropic Messages
"""

from app.config import settings
from app.models import LLM_PROVIDER_NAMES

PROVIDER_NAMES = LLM_PROVIDER_NAMES

# 每种格式映射到 LiteLLM 的 custom_llm_provider。
FORMAT_LITELLM_PROVIDER = {
    "openai-chat": "openai",
    "openai-responses": "openai",
    "anthropic": "anthropic",
}


def litellm_provider(fmt: str) -> str:
    """返回某格式对应的 LiteLLM custom_llm_provider。"""
    return FORMAT_LITELLM_PROVIDER.get(fmt, fmt)


LLM_TIMEOUT_SECONDS = settings.llm_timeout_seconds
LLM_RETRIES = settings.llm_retries
