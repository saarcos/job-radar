import pytest
from fastapi.testclient import TestClient

from jobradar.api.main import app
from jobradar.config import Settings, get_settings


@pytest.mark.parametrize(
    ("model", "keys", "answer"),
    [
        (
            "anthropic:claude-opus-5-5",
            {"anthropic_api_key": "sk-ant-do-not-send"},
            {"name": "claude-opus-5-5", "key": "ANTHROPIC_API_KEY", "ready": True},
        ),
        # The key of the other provider is of no use.
        (
            "openai:gpt-x",
            {"anthropic_api_key": "sk-ant-do-not-send"},
            {"name": "gpt-x", "key": "OPENAI_API_KEY", "ready": False},
        ),
        # It runs on this computer: there is no key to set.
        ("ollama:qwen3.5:9b", {}, {"name": "qwen3.5:9b", "key": None, "ready": True}),
    ],
)
def test_the_model_says_if_it_has_its_key_and_never_the_key(model, keys, answer):
    settings = Settings(
        _env_file=None,
        database_url="postgresql://x:x@localhost/x",
        llm_model=model,
        **{"anthropic_api_key": None, "openai_api_key": None} | keys,
    )
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        response = TestClient(app).get("/api/model")
    finally:
        app.dependency_overrides.clear()

    assert response.json() == answer
    assert "do-not-send" not in response.text
