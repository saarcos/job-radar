import hashlib
import json
from collections.abc import Iterable, Mapping, Sequence

from sqlalchemy import func, true
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow, JobPostingSourceRow
from jobradar.domain.entities import JobData, RawJob

# What a sync overwrites on a posting it has seen before: everything the
# sources say. Not status, which the user sets, nor first_seen_at. The posting
# reflects the best source that listed it in the latest sync that listed it
# (IMPLEMENTATION.md §5).
_REFRESHED = (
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


def upsert_postings(
    session: Session, jobs: Sequence[JobData]
) -> tuple[dict[str, int], int]:
    """Insert or refresh one posting per job, and reopen any that was closed.

    Args:
        jobs: Already merged: one per canonical key. Postgres refuses an
            INSERT that would update the same row twice.

    Returns:
        The id of each posting by canonical key, and how many were new.
    """
    if not jobs:
        return {}, 0
    rows = insert(JobPostingRow).values(
        [
            {"canonical_key": job.canonical_key}
            | {column: getattr(job, column) for column in _REFRESHED}
            for job in jobs
        ]
    )
    statement = rows.on_conflict_do_update(
        index_elements=[JobPostingRow.canonical_key],
        set_={column: rows.excluded[column] for column in _REFRESHED}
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
    if not values:
        return
    rows = insert(JobPostingSourceRow).values(values)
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


# Sorted keys: the same payload hashes the same whatever order the source sent
# its fields in.
def _content_hash(raw: RawJob) -> str:
    canonical = json.dumps(
        raw.payload, sort_keys=True, ensure_ascii=False, separators=(",", ":")
    )
    return hashlib.sha256(canonical.encode()).hexdigest()
