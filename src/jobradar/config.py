from dataclasses import dataclass
from functools import lru_cache
from typing import cast, get_args

from pydantic import HttpUrl, PostgresDsn, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from jobradar.ports.llm import LLMProvider


@dataclass(frozen=True)
class ModelChoice:
    """The model that a task asks.

    Attributes:
        provider: Who runs it.
        name: Its id, without the provider.
        key: The provider's key; None if it is not set, or if it has none.
    """

    provider: LLMProvider
    name: str
    key: SecretStr | None

    @property
    def local(self) -> bool:
        """Whether it runs on the user's own computer, for free."""
        return self.provider == "ollama"

    @property
    def key_variable(self) -> str | None:
        """The line of .env its key goes in; None if it needs none."""
        return None if self.local else f"{self.provider.upper()}_API_KEY"

    @property
    def ready(self) -> bool:
        """Whether .env has all it takes to ask it."""
        return self.local or self.key is not None


class Settings(BaseSettings):
    # Real environment variables take precedence over .env, which is how
    # docker-compose.yml points the api container at db:5432.
    # extra="ignore": .env also holds the POSTGRES_* variables for the db service.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: PostgresDsn

    # "provider:model", so one line changes both and they cannot disagree.
    llm_model: str = "anthropic:claude-opus-5-5"
    # In place of llm_model, for one task. The properties below have the result.
    llm_model_resume: str | None = None
    llm_model_import: str | None = None
    llm_model_summary: str | None = None
    # Optional: without them everything but what calls a model works. SecretStr
    # keeps them out of logs and tracebacks.
    anthropic_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    # Not localhost, for the reason .env.example gives in DATABASE_URL.
    # docker-compose.yml points the api container at the computer it runs on.
    ollama_url: HttpUrl = HttpUrl("http://127.0.0.1:11434")

    @field_validator(
        "llm_model", "llm_model_resume", "llm_model_import", "llm_model_summary"
    )
    @classmethod
    def _names_a_known_provider(cls, value: str | None) -> str | None:
        if value is None:
            return None
        provider, _, model = value.partition(":")
        providers = get_args(LLMProvider)
        if provider not in providers or not model:
            raise ValueError(
                f"expected provider:model, with provider one of {providers}"
            )
        # Ollama lists them with the others, and the screen says that what a
        # model of Ollama reads stays on this computer.
        if provider == "ollama" and model.endswith("cloud"):
            raise ValueError(f"{model} runs on Ollama's servers: choose a local one")
        return value

    # As .env.example leaves them until the user fills them in.
    @field_validator(
        "anthropic_api_key",
        "openai_api_key",
        "llm_model_resume",
        "llm_model_import",
        "llm_model_summary",
        mode="before",
    )
    @classmethod
    def _empty_is_missing(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def resume_model(self) -> ModelChoice:
        """The model that adapts the resume to a posting."""
        return self._chosen(self.llm_model_resume)

    @property
    def import_model(self) -> ModelChoice:
        """The model that reads a resume, or what the user types about themselves."""
        return self._chosen(self.llm_model_import)

    @property
    def summary_model(self) -> ModelChoice:
        """The model that summarizes a posting."""
        return self._chosen(self.llm_model_summary)

    def _chosen(self, own: str | None) -> ModelChoice:
        provider, _, name = (own or self.llm_model).partition(":")
        keys = {"anthropic": self.anthropic_api_key, "openai": self.openai_api_key}
        # The validator refuses any other provider.
        return ModelChoice(cast(LLMProvider, provider), name, keys.get(provider))

    @property
    def ollama_address(self) -> str:
        """Where Ollama listens, with no slash at the end."""
        return str(self.ollama_url).rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()
