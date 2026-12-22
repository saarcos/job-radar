"""What the language models have cost."""

from fastapi import APIRouter

from jobradar.api.dependencies import AppSettings, DbSession
from jobradar.application.spend import Spend, get_spend

router = APIRouter(tags=["spend"])


@router.get("/spend")
def read_spend(session: DbSession, settings: AppSettings) -> Spend:
    """An estimate, at public prices. Amounts are text, to lose no decimals."""
    return get_spend(session, settings.llm_provider, settings.llm_model_name)
