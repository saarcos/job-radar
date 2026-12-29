"""What the API reads about postings; postings.py holds what the sync writes."""

from collections.abc import Collection
from datetime import datetime, timedelta
from typing import NamedTuple

from sqlalchemy import exists, func, or_, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    JobPostingRow,
    JobPostingSourceRow,
    SourceRow,
)
from jobradar.domain.entities import Status, StoredPosting
from jobradar.domain.region import Eligibility


class OpenPosting(NamedTuple):
    """A posting as stored, and as the prefilter reads it."""

    row: JobPostingRow
    stored: StoredPosting


class Sighting(NamedTuple):
    """One listing of a posting at one source.

    Attributes:
        source: The slug of the source.
        url: Link to the posting at that source.
        expires_at: Until when this listing runs; None if the source does not
            say.
        last_seen_at: When the source listed it last.
    """

    source: str
    url: str
    expires_at: datetime | None
    last_seen_at: datetime


def open_postings(
    session: Session,
    *,
    now: datetime,
    max_age_days: int,
    source_slugs: Collection[str] | None,
    status: Status | None,
) -> list[OpenPosting]:
    """The open postings a profile could show, most recently published first.

    A coarse cut to load fewer rows, not the filter: it must never drop what
    the prefilter would keep, or the posting disappears without a trace.

    Args:
        now: The same time the prefilter gets.
        max_age_days: The profile's; as in the prefilter, an expiry date wins
            over the age, and a posting without dates is kept.
        source_slugs: Only postings with a sighting from one of these sources;
            None or empty means every source.
        status: Only postings with this status; None means any.
    """
    applied = exists().where(ApplicationRow.job_posting_id == JobPostingRow.id)
    query = (
        select(JobPostingRow, applied)
        .where(
            JobPostingRow.is_open,
            or_(
                JobPostingRow.expires_at > now,
                JobPostingRow.expires_at.is_(None)
                & or_(
                    JobPostingRow.posted_at.is_(None),
                    JobPostingRow.posted_at >= now - timedelta(days=max_age_days),
                ),
            ),
        )
        # The id makes the order total: postings with the same date would
        # otherwise move between pages.
        .order_by(JobPostingRow.posted_at.desc().nulls_last(), JobPostingRow.id.desc())
    )
    if status is not None:
        query = query.where(JobPostingRow.status == status)
    if source_slugs:
        query = query.where(
            exists()
            .where(JobPostingSourceRow.job_posting_id == JobPostingRow.id)
            .where(JobPostingSourceRow.source_id == SourceRow.id)
            .where(SourceRow.slug.in_(source_slugs))
        )
    return [
        OpenPosting(row, _to_stored_posting(row, applied))
        for row, applied in session.execute(query)
    ]


def postings_of(
    session: Session, source_slug: str, *, status: Status | None
) -> list[JobPostingRow]:
    """The open postings of one source, the last one it listed first, with no filter.

    Args:
        status: Only postings with this status; None means any but the dismissed.
            One the user applied to is in no list.
    """
    # Grouped: a source can list the same posting twice.
    listed = (
        select(
            JobPostingSourceRow.job_posting_id,
            func.max(JobPostingSourceRow.first_seen_at).label("at"),
        )
        .join(SourceRow, SourceRow.id == JobPostingSourceRow.source_id)
        .where(SourceRow.slug == source_slug)
        .group_by(JobPostingSourceRow.job_posting_id)
        .subquery()
    )
    query = (
        select(JobPostingRow)
        .join(listed, listed.c.job_posting_id == JobPostingRow.id)
        .where(
            JobPostingRow.is_open,
            JobPostingRow.status != "dismissed"
            if status is None
            else JobPostingRow.status == status,
            ~exists().where(ApplicationRow.job_posting_id == JobPostingRow.id),
        )
        .order_by(listed.c.at.desc(), JobPostingRow.id.desc())
    )
    return list(session.scalars(query))


def eligibility_of(row: JobPostingRow) -> Eligibility | None:
    """Where applicants may be, as the source said it; None if it did not."""
    regions, countries = row.eligible_regions, row.eligible_countries
    # Both NULL or neither, by the CHECK on the table.
    if regions is None or countries is None:
        return None
    return Eligibility(frozenset(regions), frozenset(countries))


def _to_stored_posting(row: JobPostingRow, applied: bool) -> StoredPosting:
    return StoredPosting(
        id=row.id,
        company=row.company,
        title=row.title,
        description_md=row.description_md,
        posted_at=row.posted_at,
        expires_at=row.expires_at,
        eligibility=eligibility_of(row),
        seniority_hint=row.seniority_hint,
        language=row.language,
        status=row.status,
        applied=applied,
    )


def get_posting(session: Session, posting_id: int) -> JobPostingRow | None:
    return session.get(JobPostingRow, posting_id)


def sightings_by_posting(
    session: Session, posting_ids: Collection[int]
) -> dict[int, list[Sighting]]:
    """The sightings of each posting, best source first.

    Only the columns shown: payload_json is several KB per row.
    """
    query = (
        select(
            JobPostingSourceRow.job_posting_id,
            SourceRow.slug,
            JobPostingSourceRow.url,
            JobPostingSourceRow.expires_at,
            JobPostingSourceRow.last_seen_at,
        )
        .join(SourceRow, SourceRow.id == JobPostingSourceRow.source_id)
        .where(JobPostingSourceRow.job_posting_id.in_(posting_ids))
        .order_by(SourceRow.priority, JobPostingSourceRow.id)
    )
    sightings: dict[int, list[Sighting]] = {}
    for posting_id, source, url, expires_at, last_seen_at in session.execute(query):
        sighting = Sighting(source, url, expires_at, last_seen_at)
        sightings.setdefault(posting_id, []).append(sighting)
    return sightings
