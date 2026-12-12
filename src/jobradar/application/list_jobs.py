from dataclasses import dataclass
from datetime import UTC, datetime

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SearchProfileRow
from jobradar.adapters.persistence.repositories.posting_queries import (
    open_postings,
    sightings_by_posting,
)
from jobradar.adapters.persistence.repositories.search_profiles import (
    default_profile,
    get_profile,
    to_search_profile,
)
from jobradar.application.errors import NotFoundError
from jobradar.application.job_detail import Job
from jobradar.domain import prefilter
from jobradar.domain.entities import Status


@dataclass(frozen=True)
class JobPage:
    """One page of the postings a profile shows.

    Attributes:
        jobs: The postings of this page.
        total: How many postings the profile shows, over every page.
    """

    jobs: list[Job]
    total: int


def list_jobs(
    session: Session,
    *,
    profile_id: int | None,
    status: Status | None,
    page: int,
    size: int,
) -> JobPage:
    """The open postings a search profile shows, most recently published first.

    SQL makes a coarse cut, the rules run in Python over what is left, and
    only then the page is taken: the total is known only after filtering
    (IMPLEMENTATION.md §6).

    Args:
        profile_id: None uses the default profile.
        status: Only postings with this status. 'dismissed' lists the
            dismissed postings that pass every other rule; None lists what the
            profile shows, which never includes them.
        page: From 1. A page past the end is empty.

    Raises:
        NotFoundError: There is no such profile, or no default one.
    """
    row = _profile(session, profile_id)
    profile = to_search_profile(row)
    now = datetime.now(UTC)
    ignore: tuple[prefilter.Rule, ...] = ("status",) if status == "dismissed" else ()
    candidates = open_postings(
        session,
        now=now,
        max_age_days=profile.max_age_days,
        source_slugs=row.source_slugs,
        status=status,
    )
    matched = [
        candidate.row
        for candidate in candidates
        if prefilter.matches(candidate.stored, profile, now, ignore=ignore)
    ]
    shown = matched[(page - 1) * size : page * size]
    sightings = sightings_by_posting(session, [posting.id for posting in shown])
    return JobPage(
        jobs=[Job(posting, sightings.get(posting.id, [])) for posting in shown],
        total=len(matched),
    )


def _profile(session: Session, profile_id: int | None) -> SearchProfileRow:
    if profile_id is None:
        row = default_profile(session)
        missing = "no default search profile"
    else:
        row = get_profile(session, profile_id)
        missing = f"search profile {profile_id} not found"
    if row is None:
        raise NotFoundError(missing)
    return row
