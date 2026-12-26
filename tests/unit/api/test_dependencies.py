import pytest

from jobradar.adapters.llm.anthropic_client import AnthropicClient
from jobradar.adapters.llm.ollama_client import OllamaClient
from jobradar.adapters.llm.openai_client import OpenAIClient
from jobradar.api.dependencies import import_model, resume_model, summary_model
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
    settings = Settings(
        _env_file=None,
        database_url="postgresql://x:x@localhost/x",
        llm_model=model,
        llm_model_resume=None,
        llm_model_import=None,
        llm_model_summary=None,
    )

    assert isinstance(resume_model(settings), client)
    assert isinstance(import_model(settings), client)
    assert isinstance(summary_model(settings), client)


def test_each_task_gets_the_adapter_of_its_own_model():
    settings = Settings(
        _env_file=None,
        database_url="postgresql://x:x@localhost/x",
        llm_model_resume="openai:some",
        llm_model_import="ollama:some:9b",
        llm_model_summary="anthropic:some",
    )

    assert isinstance(resume_model(settings), OpenAIClient)
    assert isinstance(import_model(settings), OllamaClient)
    assert isinstance(summary_model(settings), AnthropicClient)
