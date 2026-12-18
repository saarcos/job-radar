"""What the user applied to."""

from fastapi import APIRouter, status

from jobradar.api.dependencies import DbSession
from jobradar.api.schemas import ApplicationIn, ApplicationOut, ApplicationSummaryOut
from jobradar.application.applications import (
    delete_application,
    list_applications,
    record_application,
    save_application,
)

router = APIRouter(tags=["applications"])


@router.get("/applications")
def read_applications(session: DbSession) -> list[ApplicationSummaryOut]:
    """Everything you applied to, the latest first, closed postings too."""
    return [
        ApplicationSummaryOut.model_validate(application)
        for application in list_applications(session)
    ]


@router.post(
    "/jobs/{job_id}/application",
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_404_NOT_FOUND: {
            "description": "No such posting, or it has no such resume version"
        },
        status.HTTP_409_CONFLICT: {
            "description": "The posting already has an application"
        },
    },
)
def apply_to_job(
    session: DbSession, job_id: int, body: ApplicationIn
) -> ApplicationOut:
    """Record that you applied to a posting: it leaves the list."""
    application = record_application(session, job_id, **body.model_dump())
    return ApplicationOut.model_validate(application)


@router.put(
    "/applications/{application_id}",
    responses={
        status.HTTP_404_NOT_FOUND: {
            "description": "No such application, or its posting has no such resume"
            " version"
        }
    },
)
def put_application(
    session: DbSession, application_id: int, body: ApplicationIn
) -> ApplicationOut:
    """Replace what an application says. A new status goes into its history."""
    application = save_application(session, application_id, **body.model_dump())
    return ApplicationOut.model_validate(application)


@router.delete(
    "/applications/{application_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={status.HTTP_404_NOT_FOUND: {"description": "No such application"}},
)
def remove_application(session: DbSession, application_id: int) -> None:
    """Delete an application with its history: its posting is back in the list."""
    delete_application(session, application_id)
