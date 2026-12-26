"""What the language models have cost."""

from fastapi import APIRouter

from jobradar.api.dependencies import AppSettings, DbSession
from jobradar.application.spend import Spend, get_spend

router = APIRouter(tags=["spend"])


@router.get("/spend")
def read_spend(session: DbSession, settings: AppSettings) -> Spend:
    """An estimate, at public prices. Amounts are text, to lose no decimals."""
    model = settings.resume_model
    return get_spend(session, model.provider, model.name)
