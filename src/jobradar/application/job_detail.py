from dataclasses import dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ApplicationRow, JobPostingRow
from jobradar.adapters.persistence.repositories.applications import application_to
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


@dataclass(frozen=True)
class JobDetail(Job):
    """A posting, with what the list does not need.

    Attributes:
        application: The user's application to it; None if there is none.
    """

    application: ApplicationRow | None


def get_job(session: Session, posting_id: int) -> JobDetail:
    """The posting, open or closed. Reading it does not mark it as seen.

    Raises:
        NotFoundError: No posting has this id.
    """
    posting = find_posting(session, posting_id)
    sightings = sightings_by_posting(session, [posting_id])
    return JobDetail(
        posting,
        sightings.get(posting_id, []),
        application_to(session, posting_id),
    )


def set_status(session: Session, posting_id: int, status: Status) -> JobDetail:
    """Store what the user did with the posting, and commit.

    Raises:
        NotFoundError: No posting has this id.
    """
    find_posting(session, posting_id).status = status
    session.commit()
    return get_job(session, posting_id)


def find_posting(session: Session, posting_id: int) -> JobPostingRow:
    """The stored posting.

    Raises:
        NotFoundError: No posting has this id.
    """
    posting = get_posting(session, posting_id)
    if posting is None:
        raise NotFoundError(f"posting {posting_id} not found")
    return posting
