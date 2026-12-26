"""The language models the app is set up to ask."""

from fastapi import APIRouter

from jobradar.api.dependencies import AppSettings
from jobradar.api.schemas import ModelOut, ModelsOut

router = APIRouter(tags=["model"])


@router.get("/model")
def read_models(settings: AppSettings) -> ModelsOut:
    """The model of each task, and whether it can be asked. Keys are never sent."""
    return ModelsOut(
        resume=ModelOut.of(settings.resume_model),
        import_=ModelOut.of(settings.import_model),
        summary=ModelOut.of(settings.summary_model),
    )
