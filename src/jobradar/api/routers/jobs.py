from typing import Annotated

from fastapi import APIRouter, Query, Response, status

from jobradar.api.dependencies import DbSession
from jobradar.api.schemas import (
    HandpickedOut,
    JobDetailOut,
    JobPageOut,
    JobStatusIn,
    LinkedInPostingIn,
)
from jobradar.application.handpick import handpick_linkedin
from jobradar.application.job_detail import get_job, set_status
from jobradar.application.list_jobs import list_jobs
from jobradar.domain.entities import Status

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("")
def read_jobs(
    session: DbSession,
    profile_id: int | None = None,
    status: Status | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    # The screen asks for the whole list at once: marking postings moves them
    # between pages, and the next page would skip some.
    size: Annotated[int, Query(ge=1, le=2000)] = 50,
) -> JobPageOut:
    """The open postings a search profile shows, the default one if none is given.

    Dismissed postings are hidden; `status=dismissed` lists them.
    """
    jobs = list_jobs(
        session, profile_id=profile_id, status=status, page=page, size=size
    )
    return JobPageOut.of(jobs, page, size)


@router.get("/{job_id}")
def read_job(session: DbSession, job_id: int) -> JobDetailOut:
    """One posting, open or closed. Reading it does not mark it as seen."""
    return JobDetailOut.of(get_job(session, job_id))


@router.patch("/{job_id}")
def mark_job(session: DbSession, job_id: int, body: JobStatusIn) -> JobDetailOut:
    """Mark a posting as seen or dismissed; `seen` undoes a dismissal."""
    return JobDetailOut.of(set_status(session, job_id, body.status))


@router.post(
    "/linkedin",
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_200_OK: {
            "model": HandpickedOut,
            "description": "It was stored already, from LinkedIn or another source",
        }
    },
)
def send_from_linkedin(
    session: DbSession, body: LinkedInPostingIn, response: Response
) -> HandpickedOut:
    """Store the posting you have open on LinkedIn, sent by the extension."""
    posting = body.model_dump()
    handpicked = handpick_linkedin(session, posting.pop("job_id"), posting)
    if not handpicked.new:
        response.status_code = status.HTTP_200_OK
    return HandpickedOut.model_validate(handpicked)
