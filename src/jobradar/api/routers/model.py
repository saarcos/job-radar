"""The language model the app is set up to ask."""

from fastapi import APIRouter

from jobradar.api.dependencies import AppSettings
from jobradar.api.schemas import ModelOut

router = APIRouter(tags=["model"])


@router.get("/model")
def read_model(settings: AppSettings) -> ModelOut:
    """Which model it is, and whether its key is set. The key is never sent."""
    return ModelOut(
        name=settings.llm_model_name,
        key=settings.llm_key_variable,
        ready=settings.llm_key is not None,
    )
