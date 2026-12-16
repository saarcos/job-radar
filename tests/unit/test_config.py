import pytest
from pydantic import ValidationError

from jobradar.config import Settings

DATABASE_URL = "postgresql+psycopg://user:secret@127.0.0.1:5433/db"


@pytest.fixture(autouse=True)
def without_the_users_settings(monkeypatch):
    # A key or a model exported in the shell would win over the defaults.
    for name in ("LLM_MODEL", "ANTHROPIC_API_KEY", "OPENAI_API_KEY"):
        monkeypatch.delenv(name, raising=False)


def settings(**values: str) -> Settings:
    # _env_file=None: the .env of whoever runs the tests is not read.
    return Settings(_env_file=None, database_url=DATABASE_URL, **values)


def test_without_llm_settings_the_app_can_still_start():
    loaded = settings()

    assert (loaded.llm_provider, loaded.llm_model_name) == (
        "anthropic",
        "claude-opus-5-5",
    )
    assert loaded.anthropic_api_key is None
    assert loaded.openai_api_key is None


def test_the_model_says_its_provider():
    loaded = settings(llm_model="openai:some-model")

    assert (loaded.llm_provider, loaded.llm_model_name) == ("openai", "some-model")


@pytest.mark.parametrize(
    "wrong", ["claude-opus-5-5", "other:model", "anthropic:", ":model", ""]
)
def test_a_model_without_a_known_provider_is_refused(wrong: str):
    with pytest.raises(ValidationError, match="provider:model"):
        settings(llm_model=wrong)


def test_an_empty_key_is_no_key():
    assert settings(anthropic_api_key="").anthropic_api_key is None


def test_a_key_is_not_printed_with_the_settings():
    loaded = settings(anthropic_api_key="sk-ant-do-not-print")

    assert "do-not-print" not in repr(loaded)
