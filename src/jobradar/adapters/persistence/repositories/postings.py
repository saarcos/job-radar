import hashlib
import json
from collections.abc import Collection, Iterable, Mapping, Sequence
from datetime import datetime
from itertools import batched
from typing import Any

from sqlalchemy import (
    ColumnElement,
    Exists,
    and_,
    delete,
    exists,
    func,
    or_,
    select,
    true,
    update,
)
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    JobPostingRow,
    JobPostingSourceRow,
    SourceRow,
)
from jobradar.domain.entities import JobData, RawJob

# Postgres takes 65,535 values in a statement, and a posting has some 16.
_ROWS_AT_ONCE = 1000

# The fields of JobData stored as they are, one column each.
_AS_IS = (
    "company",
    "title",
    "url",
    "description_md",
    "region_hint",
    "salary_raw",
    "remote_modality",
    "seniority_hint",
    "applications_count",
    "language",
    "posted_at",
    "expires_at",
)
# What a sync overwrites on a posting it has seen before: everything the
# sources say. Not status, which the user sets, nor first_seen_at. The posting
# reflects the best source that listed it in the latest sync that listed it
# (IMPLEMENTATION.md §5).
_REFRESHED = (*_AS_IS, "eligible_regions", "eligible_countries")


def upsert_postings(
    session: Session, jobs: Sequence[JobData], *, refresh: bool = True
) -> tuple[dict[str, int], int]:
    """Insert or refresh one posting per job, and reopen any that was closed.

    Args:
        jobs: Already merged: one per canonical key. Postgres refuses an
            INSERT that would update the same row twice.
        refresh: Whether a posting stored before takes what its job says. A
            sync has already chosen the best source; a posting sent by hand
            has not been compared with what is stored, which stays.

    Returns:
        The id of each posting by canonical key, and how many were new.
    """
    key_to_id: dict[str, int] = {}
    new = 0
    for some in batched(jobs, _ROWS_AT_ONCE):
        stored, added = _upsert(session, some, refresh=refresh)
        key_to_id |= stored
        new += added
    return key_to_id, new


def _upsert(
    session: Session, jobs: Sequence[JobData], *, refresh: bool
) -> tuple[dict[str, int], int]:
    rows = insert(JobPostingRow).values([_columns(job) for job in jobs])
    statement = rows.on_conflict_do_update(
        index_elements=[JobPostingRow.canonical_key],
        set_={column: rows.excluded[column] for column in _REFRESHED if refresh}
        | {"last_seen_at": func.now(), "is_open": true(), "closed_at": None},
    ).returning(
        JobPostingRow.canonical_key,
        JobPostingRow.id,
        # now() is the start of the transaction, and first_seen_at defaults to
        # it: equal only for rows this transaction inserted.
        JobPostingRow.first_seen_at == func.now(),
    )
    key_to_id: dict[str, int] = {}
    new = 0
    for key, posting_id, is_new in session.execute(statement):
        key_to_id[key] = posting_id
        new += is_new
    return key_to_id, new


def _columns(job: JobData) -> dict[str, Any]:
    eligibility = job.eligibility
    # Both NULL when unknown, as the CHECK requires. Sorted, so the same
    # eligibility is always stored the same way.
    regions = None if eligibility is None else sorted(eligibility.regions)
    countries = None if eligibility is None else sorted(eligibility.countries)
    return (
        {"canonical_key": job.canonical_key}
        | {column: getattr(job, column) for column in _AS_IS}
        | {"eligible_regions": regions, "eligible_countries": countries}
    )


def save_sightings(
    session: Session,
    sightings: Iterable[tuple[int, RawJob, JobData]],
    key_to_id: Mapping[str, int],
) -> None:
    """Insert or refresh the sighting of each (source id, raw, job).

    Args:
        sightings: At most one per (source id, external id), for the same
            reason as in upsert_postings.
        key_to_id: Posting ids by canonical key, from upsert_postings. A
            sighting points to the posting of its job's key, even if it pointed
            to another one before: the source changed the company or title.
    """
    values = [
        {
            "job_posting_id": key_to_id[job.canonical_key],
            "source_id": source_id,
            "external_id": raw.external_id,
            "url": raw.url,
            "payload_json": raw.payload,
            "content_hash": _content_hash(raw),
            # This listing's own, not the merged one on the posting.
            "expires_at": job.expires_at,
        }
        for source_id, raw, job in sightings
    ]
    for some in batched(values, _ROWS_AT_ONCE):
        _upsert_sightings(session, some)


def _upsert_sightings(session: Session, values: Sequence[dict[str, Any]]) -> None:
    rows = insert(JobPostingSourceRow).values(list(values))
    refreshed = ("job_posting_id", "url", "payload_json", "content_hash", "expires_at")
    session.execute(
        rows.on_conflict_do_update(
            index_elements=[
                JobPostingSourceRow.source_id,
                JobPostingSourceRow.external_id,
            ],
            set_={column: rows.excluded[column] for column in refreshed}
            | {"last_seen_at": func.now()},
        )
    )


def source_id_of(session: Session, slug: str) -> int:
    """The id of a source the migrations seed."""
    return session.scalars(select(SourceRow.id).where(SourceRow.slug == slug)).one()


def sighted_posting(session: Session, source_id: int, external_id: str) -> int | None:
    """The id of the posting a source lists with this id; None if it lists none."""
    return session.scalar(
        select(JobPostingSourceRow.job_posting_id).where(
            JobPostingSourceRow.source_id == source_id,
            JobPostingSourceRow.external_id == external_id,
        )
    )


def remove_sightings(session: Session, posting_id: int, source_id: int) -> int:
    """Delete what one source listed of a posting; return how many there were.

    The posting stays, and open: close_orphans() closes it if none is left.
    """
    statement = (
        delete(JobPostingSourceRow)
        .where(
            JobPostingSourceRow.job_posting_id == posting_id,
            JobPostingSourceRow.source_id == source_id,
        )
        .returning(JobPostingSourceRow.id)
    )
    return len(session.execute(statement).all())


def close_orphans(session: Session) -> int:
    """Close the open postings left without any sighting; return how many.

    A posting loses its last sighting when its source renames it: the sighting
    moves to the posting of the new name. Or when the user removes one they sent
    from LinkedIn. Nothing else would ever close it, because closing by absence
    needs a sighting to judge.
    """
    statement = (
        update(JobPostingRow)
        .where(JobPostingRow.is_open, ~_sightings_of_posting())
        .values(is_open=False, closed_at=func.now())
        .returning(JobPostingRow.id)
    )
    return len(session.execute(statement).all())


def count_open_sightings(
    session: Session, source_id: int, cutoff: datetime
) -> tuple[int, int]:
    """Count the source's sightings of open postings, and those stale at cutoff.

    Only open postings: the sightings of closed ones stay stale forever, and
    counting them would sooner or later put over half of any source's
    sightings past the 50% cut for good.

    Returns:
        How many sightings of the source belong to open postings, and how many
        of those were last seen before cutoff.
    """
    stale = JobPostingSourceRow.last_seen_at < cutoff
    query = (
        select(func.count(), func.count().filter(stale))
        .select_from(JobPostingSourceRow)
        .join(JobPostingRow, JobPostingRow.id == JobPostingSourceRow.job_posting_id)
        .where(JobPostingSourceRow.source_id == source_id, JobPostingRow.is_open)
    )
    open_sightings, missing = session.execute(query).one()
    return open_sightings, missing


def close_missing(
    session: Session, cutoffs: Mapping[int, datetime], retired: Collection[int]
) -> int:
    """Close the open postings none of whose sightings is alive; return how many.

    Args:
        cutoffs: The start of the latest successful run of each source that
            can be judged, by source id. A source left out tells nothing: its
            sightings stay alive.
        retired: The ids of the sources no sync reads anymore. Their sightings
            are dead: nothing would ever say that the listing is gone.

    A sighting is alive when its source is not retired and one of these is true:
    its source is not in cutoffs, it was seen at or after its source's cutoff,
    or its listing has not expired yet. A posting closes only if a judged source
    saw it, and none of its sightings is alive.
    """
    if not cutoffs:
        return 0
    sighting = JobPostingSourceRow
    listed = or_(
        sighting.source_id.not_in(cutoffs),
        # One condition per source: each has its own cutoff. The cutoff is
        # compared with the sighting's last_seen_at, refreshed only by its own
        # source, never with the posting's, which any source refreshes.
        *(
            and_(sighting.source_id == source_id, sighting.last_seen_at >= cutoff)
            for source_id, cutoff in cutoffs.items()
        ),
        sighting.expires_at > func.now(),
    )
    alive = and_(sighting.source_id.not_in(retired), listed)
    statement = (
        update(JobPostingRow)
        .where(
            JobPostingRow.is_open,
            _sightings_of_posting(sighting.source_id.in_(cutoffs)),
            ~_sightings_of_posting(alive),
        )
        .values(is_open=False, closed_at=func.now())
        .returning(JobPostingRow.id)
    )
    return len(session.execute(statement).all())


# EXISTS a sighting of the posting being updated, meeting the conditions.
def _sightings_of_posting(*conditions: ColumnElement[bool]) -> Exists:
    return exists().where(
        JobPostingSourceRow.job_posting_id == JobPostingRow.id, *conditions
    )


# Sorted keys: the same payload hashes the same whatever order the source sent
# its fields in.
def _content_hash(raw: RawJob) -> str:
    canonical = json.dumps(
        raw.payload, sort_keys=True, ensure_ascii=False, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode()).hexdigest()
