"""The postings the user picks by hand, one at a time, on LinkedIn."""

from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.postings import (
    save_sightings,
    sighted_posting,
    source_id_of,
    upsert_postings,
)
from jobradar.adapters.sources import linkedin
from jobradar.application.errors import UnusableInputError


@dataclass(frozen=True)
class Handpicked:
    """Where a posting the user sent is stored.

    Attributes:
        id: The posting's id in job_postings.
        new: Whether it was not stored before, from LinkedIn or anywhere else.
    """

    id: int
    new: bool


def handpick_linkedin(
    session: Session, job_id: str, posting: dict[str, Any]
) -> Handpicked:
    """Store a posting the user sent from LinkedIn, and commit.

    No sync closes it: one closes only what the sources it fetched stopped
    listing, and no sync fetches LinkedIn. One that another source lists keeps
    what that source says, and opens again if it was closed.

    Args:
        job_id: LinkedIn's id of the posting.
        posting: What the extension read, as linkedin.raw_job() takes it.

    Raises:
        UnusableInputError: Its description has no text.
    """
    raw = linkedin.raw_job(job_id, posting)
    job = linkedin.to_job(raw)
    if job.description_md is None:
        raise UnusableInputError("the description has no text")
    source_id = source_id_of(session, linkedin.SLUG)
    # By LinkedIn's id first: with the title changed there, the name alone would
    # make another posting, and leave the resume with the old one.
    posting_id = sighted_posting(session, source_id, job_id)
    new = 0
    if posting_id is None:
        key_to_id, new = upsert_postings(session, [job], refresh=False)
        posting_id = key_to_id[job.canonical_key]
    save_sightings(session, [(source_id, raw, job)], {job.canonical_key: posting_id})
    session.commit()
    return Handpicked(posting_id, new=bool(new))
