# The only module in api/ that imports from adapters/. Routers depend on the
# names below and never on the implementations behind them.
from collections.abc import Sequence
from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from jobradar.adapters.llm.anthropic_client import AnthropicClient
from jobradar.adapters.llm.ollama_client import OllamaClient
from jobradar.adapters.llm.openai_client import OpenAIClient
from jobradar.adapters.persistence.db import get_session, ping
from jobradar.adapters.persistence.repositories.search_profiles import default_profile
from jobradar.adapters.render.weasyprint_renderer import WeasyPrintRenderer
from jobradar.adapters.sources import sources_for
from jobradar.config import ModelChoice, Settings, get_settings
from jobradar.ports.job_source import JobSource
from jobradar.ports.llm import LLMClient
from jobradar.ports.renderer import ResumeRenderer

# One per request. Nothing commits it when the request ends: a use case that
# writes commits by itself. FastAPI closes it after sending the response, so a
# commit that failed there would already have answered 200.
DbSession = Annotated[Session, Depends(get_session)]


def database_is_up(session: DbSession) -> bool:
    return ping(session)


def job_sources(session: DbSession) -> Sequence[JobSource]:
    """The sources of a sync, for the country of the default profile."""
    profile = default_profile(session)
    return sources_for(profile.country if profile else None)


JobSources = Annotated[Sequence[JobSource], Depends(job_sources)]


def resume_renderer() -> ResumeRenderer:
    return WeasyPrintRenderer()


Renderer = Annotated[ResumeRenderer, Depends(resume_renderer)]


AppSettings = Annotated[Settings, Depends(get_settings)]


def resume_model(settings: AppSettings) -> LLMClient:
    """What asks the model that adapts resumes."""
    return _client(settings, settings.resume_model)


def import_model(settings: AppSettings) -> LLMClient:
    """What asks the model that reads the user's first resume."""
    return _client(settings, settings.import_model)


def summary_model(settings: AppSettings) -> LLMClient:
    """What asks the model that summarizes a posting."""
    return _client(settings, settings.summary_model)


def _client(settings: Settings, model: ModelChoice) -> LLMClient:
    """The adapter of the model's provider. A missing key fails on the first call."""
    if model.provider == "ollama":
        return OllamaClient(settings.ollama_address, model.name)
    key = model.key.get_secret_value() if model.key else None
    if model.provider == "openai":
        return OpenAIClient(key, model.name)
    return AnthropicClient(key, model.name)


ResumeModel = Annotated[LLMClient, Depends(resume_model)]
ImportModel = Annotated[LLMClient, Depends(import_model)]
SummaryModel = Annotated[LLMClient, Depends(summary_model)]
