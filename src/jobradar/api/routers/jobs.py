from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response
from fastapi import status as http

from jobradar.api.dependencies import DbSession, SummaryModel
from jobradar.api.schemas import (
    HandpickedOut,
    JobDetailOut,
    JobPageOut,
    JobStatusIn,
    LinkedInPostingIn,
    PostingSummaryOut,
)
from jobradar.application.handpick import handpick_linkedin, remove_linkedin
from jobradar.application.job_detail import get_job, set_status
from jobradar.application.list_jobs import Apart, list_handpicked, list_jobs
from jobradar.application.summarize_posting import summarize_posting
from jobradar.domain.entities import Status

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("")
def read_jobs(
    session: DbSession,
    profile_id: int | None = None,
    handpicked: bool = False,
    apart: Apart | None = None,
    status: Status | None = None,
    page: Annotated[int, Query(ge=1)] = 1,
    # The screen asks for the whole list at once: marking postings moves them
    # between pages, and the next page would skip some.
    size: Annotated[int, Query(ge=1, le=2000)] = 50,
) -> JobPageOut:
    """The open postings a search profile shows, the default one if none is given.

    First those that say they hire where the user is, then those that say nothing of
    it, those that may hire only elsewhere, and those that say they do; the most
    recent first in each.
    With `handpicked`, those you sent from LinkedIn, which no profile filters.
    With `apart=elsewhere`, those that do not hire where the user is, but say that they
    help with the visa or the move, and ask for no more than the levels of the profile.
    With `apart=weak`, those in the fields where the user would only start, or that name
    too few technologies of their resume, and do not take beginners.
    Dismissed postings are hidden; `status=dismissed` lists them.
    """
    if apart and (handpicked or status is not None):
        raise HTTPException(
            http.HTTP_422_UNPROCESSABLE_CONTENT,
            "apart goes with neither handpicked nor status: each is its own list",
        )
    if handpicked:
        if profile_id is not None:
            raise HTTPException(
                http.HTTP_422_UNPROCESSABLE_CONTENT,
                "profile_id and handpicked cannot go together: no profile filters"
                " the postings sent by hand",
            )
        jobs = list_handpicked(session, status=status, page=page, size=size)
    else:
        jobs = list_jobs(
            session,
            profile_id=profile_id,
            status=status,
            apart=apart,
            page=page,
            size=size,
        )
    return JobPageOut.of(jobs, page, size)


@router.get("/{job_id}")
def read_job(
    session: DbSession, job_id: int, profile_id: int | None = None
) -> JobDetailOut:
    """One posting, open or closed. Reading it does not mark it as seen.

    `place` is for the country of this profile, or of the default one.
    """
    return JobDetailOut.of(get_job(session, job_id, profile_id=profile_id))


@router.patch("/{job_id}")
def mark_job(
    session: DbSession, job_id: int, body: JobStatusIn, profile_id: int | None = None
) -> JobDetailOut:
    """Mark a posting as seen or dismissed; `seen` undoes a dismissal."""
    return JobDetailOut.of(
        set_status(session, job_id, body.status, profile_id=profile_id)
    )


@router.post(
    "/{job_id}/summary",
    responses={
        http.HTTP_404_NOT_FOUND: {"description": "No such posting"},
        http.HTTP_409_CONFLICT: {
            "description": "The posting has no description, or it is already being"
            " summarized"
        },
        http.HTTP_502_BAD_GATEWAY: {"description": "The model gave no answer"},
    },
)
def summarize_job(
    session: DbSession, model: SummaryModel, job_id: int
) -> PostingSummaryOut:
    """What the job is, what it asks for and its conditions, in English.

    Returns the summary there is, unless the text of the posting has changed. If
    there is none, asks the model, which may cost money and takes a while.
    """
    return PostingSummaryOut.model_validate(summarize_posting(session, model, job_id))


@router.post(
    "/linkedin",
    status_code=http.HTTP_201_CREATED,
    responses={
        http.HTTP_200_OK: {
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
        response.status_code = http.HTTP_200_OK
    return HandpickedOut.model_validate(handpicked)


@router.delete(
    "/{job_id}/linkedin",
    status_code=http.HTTP_204_NO_CONTENT,
    responses={
        http.HTTP_404_NOT_FOUND: {
            "description": "No such posting, or it was not sent from LinkedIn"
        }
    },
)
def remove_from_linkedin(session: DbSession, job_id: int) -> None:
    """Take a posting out of those you sent from LinkedIn.

    It is closed, not deleted, and stays open if another source lists it.
    """
    remove_linkedin(session, job_id)
