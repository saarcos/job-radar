import logging
from collections.abc import Iterable, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Literal, NamedTuple

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SyncRunRow
from jobradar.adapters.persistence.repositories.postings import (
    close_missing,
    close_orphans,
    count_open_sightings,
    save_sightings,
    upsert_postings,
)
from jobradar.adapters.persistence.repositories.sync_runs import (
    SyncRun,
    enabled_sources,
    fail_interrupted_runs,
    fail_run,
    finish_run,
    last_successful_start,
    latest_runs,
    retired_sources,
    start_run,
    sync_lock,
)
from jobradar.application.errors import ConflictError
from jobradar.domain.entities import JobData, RawJob
from jobradar.domain.merge import merge_by_priority
from jobradar.ports.job_source import JobSource

logger = logging.getLogger(__name__)

# More than this share of a source's open sightings missing at once most likely
# means the source changed its format, not that half its postings closed.
MAX_MISSING_SHARE = 0.5

# Ten syncs of two sources: enough to see when each last worked.
RECENT_RUNS = 20

Closing = Literal["evaluated", "never_succeeded", "too_many_missing"]


@dataclass(frozen=True)
class SourceSummary:
    """What one source's run did, and whether its absences could close postings.

    Attributes:
        slug: The source.
        run_status: 'ok' or 'failed'.
        postings_seen: How many postings the source returned; 0 if it failed.
        error: Why the run failed; None if it did not.
        closing: 'evaluated' if its absences counted for closing;
            'never_succeeded' if it never had an 'ok' run, so absence from it
            means nothing; 'too_many_missing' if over MAX_MISSING_SHARE of its
            open sightings were missing at once.
        open_sightings: Its sightings of open postings, before closing; 0 if
            it never succeeded.
        missing: How many of those its latest 'ok' run did not list.
    """

    slug: str
    run_status: Literal["ok", "failed"]
    postings_seen: int
    error: str | None
    closing: Closing
    open_sightings: int
    missing: int


@dataclass(frozen=True)
class SyncSummary:
    """What a sync did.

    Attributes:
        sources: One per source that ran, in the order they were given.
        new_postings: Postings no source had listed before.
        closed_postings: Postings closed because no source lists them anymore.
        orphans_closed: Postings closed because they were left without any
            sighting: their source renamed them.
    """

    sources: tuple[SourceSummary, ...]
    new_postings: int
    closed_postings: int
    orphans_closed: int


class Sighting(NamedTuple):
    source_id: int
    raw: RawJob
    job: JobData


class _FetchedRun(NamedTuple):
    run: SyncRunRow
    sightings: list[Sighting]


class _Ran(NamedTuple):
    slug: str
    source_id: int
    run_status: Literal["ok", "failed"]
    postings_seen: int
    error: str | None


def sync(session: Session, sources: Sequence[JobSource]) -> SyncSummary:
    """Fetch every enabled source and store what it lists.

    Commits on its own: each run is stored as 'running' before its fetch, so a
    sync that dies midway leaves a trace. Everything after the fetches happens
    in one transaction: storing what they brought, then closing the postings
    no source lists anymore (IMPLEMENTATION.md §5).

    Only one sync runs at a time: two at once would each close postings while
    the other is still storing them.

    Args:
        session: Nothing pending in it is kept apart from the sync's commits.
        sources: The adapters to run; one whose slug is not an enabled row of
            sources is skipped.

    Raises:
        ConflictError: Another sync is running; this one did nothing.
    """
    with sync_lock(session) as acquired:
        if not acquired:
            raise ConflictError("a sync is already running")
        fail_interrupted_runs(session)
        session.commit()
        return _sync(session, sources)


def recent_runs(session: Session) -> list[SyncRun]:
    return latest_runs(session, RECENT_RUNS)


def _sync(session: Session, sources: Sequence[JobSource]) -> SyncSummary:
    # Plain values: the rows expire on every commit below.
    enabled = {row.slug: (row.id, row.priority) for row in enabled_sources(session)}
    priority = {slug: rank for slug, (_, rank) in enabled.items()}

    ran: list[_Ran] = []
    fetched: list[_FetchedRun] = []
    for source in sources:
        if source.slug not in enabled:
            continue
        source_id = enabled[source.slug][0]
        run = start_run(session, source_id)
        session.commit()
        try:
            raws = source.fetch()
            _check_links(raws, source.site)
            sightings = [Sighting(source_id, raw, source.to_job(raw)) for raw in raws]
        except Exception as exc:
            # Partial data is no data: absence from it would mean nothing.
            error = f"{type(exc).__name__}: {exc}"
            logger.warning("sync of %s failed: %s", source.slug, error)
            fail_run(session, run, error)
            session.commit()
            ran.append(_Ran(source.slug, source_id, "failed", 0, error))
            continue
        fetched.append(_FetchedRun(run, sightings))
        ran.append(_Ran(source.slug, source_id, "ok", len(raws), None))

    try:
        # A run is 'ok' only together with the sightings it brought.
        for run, sightings in fetched:
            finish_run(session, run, len(sightings))
        listed = _first_per_listing(s for f in fetched for s in f.sightings)
        merged = merge_by_priority((s.job for s in listed), priority)
        key_to_id, new_postings = upsert_postings(session, merged)
        save_sightings(session, listed, key_to_id)
        orphans_closed = close_orphans(session)
        summaries, cutoffs = _judge_sources(session, ran)
        closed_postings = close_missing(session, cutoffs, retired_sources(session))
        session.commit()
    except Exception as exc:
        session.rollback()
        error = f"{type(exc).__name__}: {exc}"
        for run, _ in fetched:
            fail_run(session, run, error)
        session.commit()
        raise

    return SyncSummary(
        sources=tuple(summaries),
        new_postings=new_postings,
        closed_postings=closed_postings,
        orphans_closed=orphans_closed,
    )


# The user opens these links. Here and not in each adapter, so a new source cannot
# go without. The start of the text, and not the host a parser finds in it: Python
# and browsers do not agree on where https://a.example\@b.example leads.
def _check_links(raws: Iterable[RawJob], site: str) -> None:
    for raw in raws:
        if not raw.url.startswith(site):
            raise ValueError(f"{raw.external_id} links to {raw.url!r}, not to {site}")


# Which sources' absences can close postings, and from when. A failed run
# changes nothing here: its source is judged by its latest 'ok' run, which
# saw what it listed then.
def _judge_sources(
    session: Session, ran: Iterable[_Ran]
) -> tuple[list[SourceSummary], dict[int, datetime]]:
    summaries: list[SourceSummary] = []
    cutoffs: dict[int, datetime] = {}
    for source in ran:
        closing: Closing
        cutoff = last_successful_start(session, source.source_id)
        if cutoff is None:
            closing, open_sightings, missing = "never_succeeded", 0, 0
        else:
            open_sightings, missing = count_open_sightings(
                session, source.source_id, cutoff
            )
            if missing > MAX_MISSING_SHARE * open_sightings:
                closing = "too_many_missing"
                logger.warning(
                    "closing skipped for %s: %d of %d open sightings missing",
                    source.slug,
                    missing,
                    open_sightings,
                )
            else:
                closing = "evaluated"
                cutoffs[source.source_id] = cutoff
        summaries.append(
            SourceSummary(
                source.slug,
                source.run_status,
                source.postings_seen,
                source.error,
                closing,
                open_sightings,
                missing,
            )
        )
    return summaries, cutoffs


# One sighting per (source, external id), the first: a source paging a list
# that shifts can return a posting twice, and Postgres refuses an INSERT that
# updates the same row twice. Done before merging, so the second copy cannot
# create a posting either.
def _first_per_listing(sightings: Iterable[Sighting]) -> list[Sighting]:
    first: dict[tuple[int, str], Sighting] = {}
    for sighting in sightings:
        first.setdefault((sighting.source_id, sighting.raw.external_id), sighting)
    return list(first.values())
