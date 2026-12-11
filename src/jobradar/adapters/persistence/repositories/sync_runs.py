from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SourceRow, SyncRunRow


def enabled_sources(session: Session) -> list[SourceRow]:
    query = select(SourceRow).where(SourceRow.enabled).order_by(SourceRow.priority)
    return list(session.scalars(query))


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
