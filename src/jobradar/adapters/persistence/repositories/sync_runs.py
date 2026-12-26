from contextlib import AbstractContextManager
from datetime import datetime
from typing import NamedTuple

from sqlalchemy import exists, func, select, update
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.locks import try_lock
from jobradar.adapters.persistence.models import SourceRow, SyncRunRow

# Names the lock among the advisory locks of this database. The number means
# nothing; every sync just has to ask for the same one.
_SYNC_LOCK = 7_265_001


class SyncRun(NamedTuple):
    """One attempt to fetch one source, as SyncRunRow, with the source's slug."""

    id: int
    source: str
    status: str
    started_at: datetime
    finished_at: datetime | None
    postings_seen: int
    error: str | None


def sync_lock(session: Session) -> AbstractContextManager[bool]:
    """Hold the lock that only one sync can have; it gives False if it was taken."""
    return try_lock(session, _SYNC_LOCK)


def enabled_sources(session: Session) -> list[SourceRow]:
    query = select(SourceRow).where(SourceRow.enabled).order_by(SourceRow.priority)
    return list(session.scalars(query))


def retired_sources(session: Session) -> list[int]:
    """The ids of the sources a sync read once, and none reads anymore.

    Not LinkedIn, which no sync ever read.
    """
    was_read = exists().where(SyncRunRow.source_id == SourceRow.id)
    return list(
        session.scalars(select(SourceRow.id).where(~SourceRow.enabled, was_read))
    )


def start_run(session: Session, source_id: int) -> SyncRunRow:
    run = SyncRunRow(source_id=source_id, status="running")
    session.add(run)
    session.flush()
    return run


def finish_run(session: Session, run: SyncRunRow, postings_seen: int) -> None:
    run.status = "ok"
    run.postings_seen = postings_seen
    run.finished_at = func.now()
    session.flush()


def fail_run(session: Session, run: SyncRunRow, error: str) -> None:
    run.status = "failed"
    run.error = error
    run.finished_at = func.now()
    session.flush()


def fail_interrupted_runs(session: Session) -> None:
    """Mark as failed the runs a sync that died left as 'running'.

    Only for whoever holds sync_lock: without it, a run in progress would be
    marked too.
    """
    session.execute(
        update(SyncRunRow)
        .where(SyncRunRow.status == "running")
        .values(
            status="failed",
            error="interrupted: a later sync found it still running",
            finished_at=func.now(),
        )
    )


def latest_runs(session: Session, limit: int) -> list[SyncRun]:
    """The latest runs of the enabled sources, newest first.

    Not those of a retired one: if its last run failed, no other would ever say
    that it is over.
    """
    query = (
        select(
            SyncRunRow.id,
            SourceRow.slug,
            SyncRunRow.status,
            SyncRunRow.started_at,
            SyncRunRow.finished_at,
            SyncRunRow.postings_seen,
            SyncRunRow.error,
        )
        .join(SourceRow, SourceRow.id == SyncRunRow.source_id)
        .where(SourceRow.enabled)
        .order_by(SyncRunRow.started_at.desc(), SyncRunRow.id.desc())
        .limit(limit)
    )
    return [SyncRun(*run) for run in session.execute(query)]


def last_successful_start(session: Session, source_id: int) -> datetime | None:
    """When the latest 'ok' run of the source started; None if it never had one.

    Sightings of the source last seen before this time are stale: the source
    listed everything it had after that, and they were not in it.
    """
    query = (
        select(SyncRunRow.started_at)
        .where(SyncRunRow.source_id == source_id, SyncRunRow.status == "ok")
        .order_by(SyncRunRow.started_at.desc())
        .limit(1)
    )
    return session.scalar(query)
