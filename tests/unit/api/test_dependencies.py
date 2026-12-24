import pytest

from jobradar.adapters.llm.anthropic_client import AnthropicClient
from jobradar.adapters.llm.ollama_client import OllamaClient
from jobradar.adapters.llm.openai_client import OpenAIClient
from jobradar.api.dependencies import llm_client
from jobradar.config import Settings


@pytest.mark.parametrize(
    ("model", "client"),
    [
        ("anthropic:claude-opus-5-5", AnthropicClient),
        ("openai:some", OpenAIClient),
        ("ollama:some:9b", OllamaClient),
    ],
)
def test_llm_model_picks_the_adapter(model: str, client: type):
    settings = Settings(database_url="postgresql://x:x@localhost/x", llm_model=model)

    assert isinstance(llm_client(settings), client)
