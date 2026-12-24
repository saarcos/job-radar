from functools import lru_cache
from typing import cast, get_args

from pydantic import HttpUrl, PostgresDsn, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

from jobradar.ports.llm import LLMProvider


class Settings(BaseSettings):
    # Real environment variables take precedence over .env, which is how
    # docker-compose.yml points the api container at db:5432.
    # extra="ignore": .env also holds the POSTGRES_* variables for the db service.
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: PostgresDsn

    # "provider:model", so one line changes both and they cannot disagree.
    llm_model: str = "anthropic:claude-opus-5-5"
    # Optional: without them everything but what calls a model works. SecretStr
    # keeps them out of logs and tracebacks.
    anthropic_api_key: SecretStr | None = None
    openai_api_key: SecretStr | None = None
    # Not localhost, for the reason .env.example gives in DATABASE_URL.
    # docker-compose.yml points the api container at the computer it runs on.
    ollama_url: HttpUrl = HttpUrl("http://127.0.0.1:11434")

    @field_validator("llm_model")
    @classmethod
    def _names_a_known_provider(cls, value: str) -> str:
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
    @field_validator("anthropic_api_key", "openai_api_key", mode="before")
    @classmethod
    def _empty_is_missing(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def llm_provider(self) -> LLMProvider:
        # The validator refuses any other.
        return cast(LLMProvider, self.llm_model.partition(":")[0])

    @property
    def llm_model_name(self) -> str:
        return self.llm_model.partition(":")[2]

    @property
    def llm_key(self) -> SecretStr | None:
        """The key of llm_model's provider; None if it is not set or has none."""
        return {
            "anthropic": self.anthropic_api_key,
            "openai": self.openai_api_key,
            "ollama": None,
        }[self.llm_provider]

    @property
    def llm_key_variable(self) -> str | None:
        """The line of .env that key goes in; None if the provider has no keys."""
        if self.llm_provider == "ollama":
            return None
        return f"{self.llm_provider.upper()}_API_KEY"

    @property
    def llm_ready(self) -> bool:
        """Whether nothing is missing in .env to call llm_model."""
        return self.llm_key_variable is None or self.llm_key is not None

    @property
    def ollama_address(self) -> str:
        """Where Ollama listens, with no slash at the end."""
        return str(self.ollama_url).rstrip("/")


@lru_cache
def get_settings() -> Settings:
    return Settings()
