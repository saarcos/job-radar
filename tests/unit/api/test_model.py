import pytest
from fastapi.testclient import TestClient

from jobradar.api.main import app
from jobradar.config import Settings, get_settings

OPUS = {
    "name": "claude-opus-5-5",
    "key": "ANTHROPIC_API_KEY",
    "ready": True,
    "local": False,
}
# It runs on this computer: there is no key to set.
QWEN = {"name": "qwen3.5:9b", "key": None, "ready": True, "local": True}


@pytest.mark.parametrize(
    ("models", "answer"),
    [
        ({}, {"resume": OPUS, "import": OPUS, "summary": OPUS}),
        (
            {"llm_model_import": "ollama:qwen3.5:9b"},
            {"resume": OPUS, "import": QWEN, "summary": OPUS},
        ),
        (
            {"llm_model_summary": "ollama:qwen3.5:9b"},
            {"resume": OPUS, "import": OPUS, "summary": QWEN},
        ),
        # The key of the other provider is of no use.
        (
            {"llm_model_resume": "openai:gpt-x"},
            {
                "resume": {
                    "name": "gpt-x",
                    "key": "OPENAI_API_KEY",
                    "ready": False,
                    "local": False,
                },
                "import": OPUS,
                "summary": OPUS,
            },
        ),
    ],
)
def test_each_task_says_if_its_model_has_its_key_and_never_the_key(models, answer):
    settings = Settings(
        _env_file=None,
        database_url="postgresql://x:x@localhost/x",
        anthropic_api_key="sk-ant-do-not-send",
        openai_api_key=None,
        **{"llm_model": "anthropic:claude-opus-5-5"}
        | {"llm_model_resume": None, "llm_model_import": None}
        | {"llm_model_summary": None}
        | models,
    )
    app.dependency_overrides[get_settings] = lambda: settings
    try:
        response = TestClient(app).get("/api/model")
    finally:
        app.dependency_overrides.clear()

    assert response.json() == answer
    assert "do-not-send" not in response.text
