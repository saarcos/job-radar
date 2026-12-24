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
from jobradar.adapters.render.weasyprint_renderer import WeasyPrintRenderer
from jobradar.adapters.sources import SOURCES
from jobradar.config import Settings, get_settings
from jobradar.ports.job_source import JobSource
from jobradar.ports.llm import LLMClient
from jobradar.ports.renderer import ResumeRenderer

# One per request. Nothing commits it when the request ends: a use case that
# writes commits by itself. FastAPI closes it after sending the response, so a
# commit that failed there would already have answered 200.
DbSession = Annotated[Session, Depends(get_session)]


def database_is_up(session: DbSession) -> bool:
    return ping(session)


def job_sources() -> Sequence[JobSource]:
    return SOURCES


JobSources = Annotated[Sequence[JobSource], Depends(job_sources)]


def resume_renderer() -> ResumeRenderer:
    return WeasyPrintRenderer()


Renderer = Annotated[ResumeRenderer, Depends(resume_renderer)]


AppSettings = Annotated[Settings, Depends(get_settings)]


def llm_client(settings: AppSettings) -> LLMClient:
    """The adapter of LLM_MODEL's provider. A missing key fails on the first call."""
    if settings.llm_provider == "ollama":
        return OllamaClient(settings.ollama_address, settings.llm_model_name)
    key = settings.llm_key.get_secret_value() if settings.llm_key else None
    if settings.llm_provider == "openai":
        return OpenAIClient(key, settings.llm_model_name)
    return AnthropicClient(key, settings.llm_model_name)


Model = Annotated[LLMClient, Depends(llm_client)]
