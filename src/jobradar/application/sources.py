"""The job boards that postings come from."""

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SourceRow
from jobradar.adapters.persistence.repositories.sync_runs import enabled_sources


def list_sources(session: Session) -> list[SourceRow]:
    """The sources a sync reads, by priority.

    Not LinkedIn, whose postings the user sends by hand: they have a list of
    their own.
    """
    return enabled_sources(session)
