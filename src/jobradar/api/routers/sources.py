from fastapi import APIRouter

from jobradar.api.dependencies import DbSession
from jobradar.api.schemas import SourceOut
from jobradar.application.sources import list_sources

router = APIRouter(tags=["sources"])


@router.get("/sources")
def read_sources(session: DbSession) -> list[SourceOut]:
    """The sources a search profile can choose from."""
    return [SourceOut.model_validate(row) for row in list_sources(session)]
