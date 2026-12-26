import pytest
from pydantic import SecretStr, ValidationError

from jobradar.config import ModelChoice, Settings

DATABASE_URL = "postgresql+psycopg://user:secret@127.0.0.1:5433/db"


@pytest.fixture(autouse=True)
def without_the_users_settings(monkeypatch):
    # A key or a model exported in the shell would win over the defaults.
    for name in (
        "LLM_MODEL",
        "LLM_MODEL_RESUME",
        "LLM_MODEL_IMPORT",
        "LLM_MODEL_SUMMARY",
        "ANTHROPIC_API_KEY",
        "OPENAI_API_KEY",
        "OLLAMA_URL",
    ):
        monkeypatch.delenv(name, raising=False)


def settings(**values: str) -> Settings:
    # _env_file=None: the .env of whoever runs the tests is not read.
    return Settings(_env_file=None, database_url=DATABASE_URL, **values)


def test_without_llm_settings_the_app_can_still_start():
    loaded = settings()

    assert loaded.resume_model == ModelChoice("anthropic", "claude-opus-5-5", None)
    assert loaded.anthropic_api_key is None
    assert loaded.openai_api_key is None


def test_the_model_says_its_provider():
    loaded = settings(llm_model="openai:some-model")

    assert loaded.resume_model == ModelChoice("openai", "some-model", None)


def test_every_task_asks_the_same_model_unless_told_otherwise():
    # As .env.example leaves the lines of the tasks.
    loaded = settings(
        llm_model="openai:some-model",
        llm_model_resume="",
        llm_model_import="",
        llm_model_summary="",
    )

    assert loaded.resume_model == loaded.import_model == loaded.summary_model
    assert loaded.import_model.name == "some-model"


def test_a_task_can_ask_a_model_of_its_own():
    loaded = settings(
        llm_model_import="ollama:qwen3.5:9b", anthropic_api_key="sk-ant-x"
    )

    assert loaded.resume_model == ModelChoice(
        "anthropic", "claude-opus-5-5", SecretStr("sk-ant-x")
    )
    assert loaded.import_model == ModelChoice("ollama", "qwen3.5:9b", None)


def test_a_model_for_summaries_leaves_the_other_tasks_as_they_were():
    before = settings()
    loaded = settings(llm_model_summary="ollama:qwen3.5:9b")

    assert loaded.summary_model == ModelChoice("ollama", "qwen3.5:9b", None)
    assert loaded.resume_model == before.resume_model
    assert loaded.import_model == before.import_model


@pytest.mark.parametrize(
    "line", ["llm_model_resume", "llm_model_import", "llm_model_summary"]
)
def test_a_wrong_model_for_a_task_says_which_line_it_is(line: str):
    with pytest.raises(ValidationError, match=f"{line}\n.*provider:model"):
        settings(**{line: "claude-opus-5-5"})


@pytest.mark.parametrize(
    "wrong", ["claude-opus-5-5", "other:model", "anthropic:", ":model", ""]
)
def test_a_model_without_a_known_provider_is_refused(wrong: str):
    with pytest.raises(ValidationError, match="provider:model"):
        settings(llm_model=wrong)


def test_a_local_model_keeps_the_colon_of_its_name():
    loaded = settings(llm_model="ollama:qwen3.5:9b")

    assert loaded.resume_model.name == "qwen3.5:9b"


def test_a_local_model_needs_no_key():
    local = settings(llm_model="ollama:qwen3.5:9b").resume_model

    assert local.local
    assert local.ready
    assert local.key_variable is None


def test_a_model_of_a_provider_is_ready_with_its_key():
    assert not settings().resume_model.ready
    # The key of the other provider is of no use.
    assert not settings(openai_api_key="sk-x").resume_model.ready

    ready = settings(anthropic_api_key="sk-ant-x").resume_model

    assert ready.ready
    assert not ready.local
    assert ready.key_variable == "ANTHROPIC_API_KEY"


@pytest.mark.parametrize("name", ["gpt-oss:120b-cloud", "some-model:cloud"])
def test_a_model_that_ollama_runs_on_its_servers_is_refused(name: str):
    # The screen says that nothing leaves the computer.
    with pytest.raises(ValidationError, match="runs on Ollama's servers"):
        settings(llm_model=f"ollama:{name}")


def test_ollama_is_looked_for_on_this_computer():
    # Not localhost: see DATABASE_URL in .env.example.
    assert settings().ollama_address == "http://127.0.0.1:11434"


def test_ollama_can_be_somewhere_else():
    loaded = settings(ollama_url="http://host.docker.internal:11434/")

    assert loaded.ollama_address == "http://host.docker.internal:11434"


def test_an_empty_key_is_no_key():
    assert settings(anthropic_api_key="").anthropic_api_key is None


def test_a_key_is_not_printed_with_the_settings():
    loaded = settings(anthropic_api_key="sk-ant-do-not-print")

    assert "do-not-print" not in repr(loaded)
