from dataclasses import dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow
from jobradar.adapters.persistence.repositories.posting_queries import (
    Sighting,
    get_posting,
    sightings_by_posting,
)
from jobradar.application.errors import NotFoundError
from jobradar.domain.entities import Status


@dataclass(frozen=True)
class Job:
    """A posting and where it is listed.

    Attributes:
        posting: The stored posting.
        sightings: Its listings, best source first.
    """

    posting: JobPostingRow
    sightings: list[Sighting]


def get_job(session: Session, posting_id: int) -> Job:
    """The posting, open or closed. Reading it does not mark it as seen.

    Raises:
        NotFoundError: No posting has this id.
    """
    posting = _posting(session, posting_id)
    sightings = sightings_by_posting(session, [posting_id])
    return Job(posting, sightings.get(posting_id, []))


def set_status(session: Session, posting_id: int, status: Status) -> Job:
    """Store what the user did with the posting, and commit.

    Raises:
        NotFoundError: No posting has this id.
    """
    _posting(session, posting_id).status = status
    session.commit()
    return get_job(session, posting_id)


def _posting(session: Session, posting_id: int) -> JobPostingRow:
    posting = get_posting(session, posting_id)
    if posting is None:
        raise NotFoundError(f"posting {posting_id} not found")
    return posting
