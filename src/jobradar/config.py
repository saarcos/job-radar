from functools import lru_cache
from typing import get_args

from pydantic import PostgresDsn, SecretStr, field_validator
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

    @field_validator("llm_model")
    @classmethod
    def _names_a_known_provider(cls, value: str) -> str:
        provider, _, model = value.partition(":")
        providers = get_args(LLMProvider)
        if provider not in providers or not model:
            raise ValueError(
                f"expected provider:model, with provider one of {providers}"
            )
        return value

    # As .env.example leaves them until the user fills them in.
    @field_validator("anthropic_api_key", "openai_api_key", mode="before")
    @classmethod
    def _empty_is_missing(cls, value: object) -> object:
        return None if value == "" else value

    @property
    def llm_provider(self) -> LLMProvider:
        # One of the two: the validator refuses any other.
        return "openai" if self.llm_model.startswith("openai:") else "anthropic"

    @property
    def llm_model_name(self) -> str:
        return self.llm_model.partition(":")[2]

    @property
    def llm_key(self) -> SecretStr | None:
        """The key of llm_model's provider; None if it is not set."""
        if self.llm_provider == "openai":
            return self.openai_api_key
        return self.anthropic_api_key

    @property
    def llm_key_variable(self) -> str:
        """The line of .env that key goes in."""
        return f"{self.llm_provider.upper()}_API_KEY"


@lru_cache
def get_settings() -> Settings:
    return Settings()
