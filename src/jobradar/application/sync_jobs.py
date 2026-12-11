import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from typing import Literal, NamedTuple

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SyncRunRow
from jobradar.adapters.persistence.repositories.postings import (
    save_sightings,
    upsert_postings,
)
from jobradar.adapters.persistence.repositories.sync_runs import (
    enabled_sources,
    fail_run,
    finish_run,
    start_run,
)
from jobradar.domain.entities import JobData, RawJob
from jobradar.domain.merge import merge_by_priority
from jobradar.ports.job_source import JobSource

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SourceSummary:
    """What one source's run did.

    Attributes:
        slug: The source.
        run_status: 'ok' or 'failed'.
        postings_seen: How many postings the source returned; 0 if it failed.
        error: Why the run failed; None if it did not.
    """

    slug: str
    run_status: Literal["ok", "failed"]
    postings_seen: int
    error: str | None


@dataclass(frozen=True)
class SyncSummary:
    """What a sync did.

    Attributes:
        sources: One per source that ran, in the order they were given.
        new_postings: Postings no source had listed before.
    """

    sources: tuple[SourceSummary, ...]
    new_postings: int


class Sighting(NamedTuple):
    source_id: int
    raw: RawJob
    job: JobData


class _FetchedRun(NamedTuple):
    run: SyncRunRow
    sightings: list[Sighting]


def sync(session: Session, sources: Sequence[JobSource]) -> SyncSummary:
    """Fetch every enabled source and store what it lists.

    Commits on its own: each run is stored as 'running' before its fetch, so a
    sync that dies midway leaves a trace, and everything the fetches brought is
    stored in one transaction at the end.

    Args:
        session: Nothing pending in it is kept apart from the sync's commits.
        sources: The adapters to run; one whose slug is not an enabled row of
            sources is skipped.
    """
    # Plain values: the rows expire on every commit below.
    enabled = {row.slug: (row.id, row.priority) for row in enabled_sources(session)}
    priority = {slug: rank for slug, (_, rank) in enabled.items()}

    summaries: list[SourceSummary] = []
    fetched: list[_FetchedRun] = []
    for source in sources:
        if source.slug not in enabled:
            continue
        source_id = enabled[source.slug][0]
        run = start_run(session, source_id)
        session.commit()
        try:
            raws = source.fetch()
            sightings = [Sighting(source_id, raw, source.to_job(raw)) for raw in raws]
        except Exception as exc:
            # Partial data is no data: absence from it would mean nothing.
            error = f"{type(exc).__name__}: {exc}"
            logger.warning("sync of %s failed: %s", source.slug, error)
            fail_run(session, run, error)
            session.commit()
            summaries.append(SourceSummary(source.slug, "failed", 0, error))
            continue
        fetched.append(_FetchedRun(run, sightings))
        summaries.append(SourceSummary(source.slug, "ok", len(raws), None))

    try:
        # A run is 'ok' only together with the sightings it brought.
        for run, sightings in fetched:
            finish_run(session, run, len(sightings))
        listed = _first_per_listing(s for f in fetched for s in f.sightings)
        merged = merge_by_priority((s.job for s in listed), priority)
        key_to_id, new_postings = upsert_postings(session, merged)
        save_sightings(session, listed, key_to_id)
        session.commit()
    except Exception as exc:
        session.rollback()
        error = f"{type(exc).__name__}: {exc}"
        for run, _ in fetched:
            fail_run(session, run, error)
        session.commit()
        raise

    return SyncSummary(sources=tuple(summaries), new_postings=new_postings)


# One sighting per (source, external id), the first: a source paging a list
# that shifts can return a posting twice, and Postgres refuses an INSERT that
# updates the same row twice. Done before merging, so the second copy cannot
# create a posting either.
def _first_per_listing(sightings: Iterable[Sighting]) -> list[Sighting]:
    first: dict[tuple[int, str], Sighting] = {}
    for sighting in sightings:
        first.setdefault((sighting.source_id, sighting.raw.external_id), sighting)
    return list(first.values())
