from fastapi import APIRouter

from jobradar.api.dependencies import DbSession, JobSources
from jobradar.api.schemas import SyncRunOut
from jobradar.application.sync_jobs import SyncSummary, recent_runs, sync

router = APIRouter(prefix="/sync", tags=["sync"])


@router.post("")
def run_sync(session: DbSession, sources: JobSources) -> SyncSummary:
    """Fetch every source and answer when it is done.

    That is about ten seconds later, or over a minute if a source asks to wait.
    409 if another sync is running. A source that fails does not fail the
    sync: its entry in the summary says so.
    """
    return sync(session, sources)


@router.get("/runs")
def read_runs(session: DbSession) -> list[SyncRunOut]:
    """The latest runs of every source, newest first."""
    return [SyncRunOut.model_validate(run) for run in recent_runs(session)]
