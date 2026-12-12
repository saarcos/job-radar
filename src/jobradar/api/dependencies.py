# The only module in api/ that imports from adapters/. Routers depend on the
# names below and never on the implementations behind them.
from typing import Annotated

from fastapi import Depends
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.db import get_session, ping

# One per request. Nothing commits it when the request ends: a use case that
# writes commits by itself. FastAPI closes it after sending the response, so a
# commit that failed there would already have answered 200.
DbSession = Annotated[Session, Depends(get_session)]


def database_is_up(session: DbSession) -> bool:
    return ping(session)
