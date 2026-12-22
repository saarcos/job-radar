"""What the user applied to, with which resume, and how it is going."""

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ApplicationRow
from jobradar.adapters.persistence.repositories.applications import (
    ApplicationSummary,
    all_applications,
    application_to,
    get_application,
    store_application,
)
from jobradar.adapters.persistence.repositories.resume_versions import get_version
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.application.job_detail import find_posting
from jobradar.application.taken import conflict_if_taken
from jobradar.domain.entities import ApplicationStatus


def list_applications(session: Session) -> list[ApplicationSummary]:
    """Every application, the latest first. No search profile filters them."""
    return all_applications(session)


def record_application(
    session: Session,
    posting_id: int,
    *,
    status: ApplicationStatus,
    resume_version_id: int | None,
    notes: str | None,
) -> ApplicationRow:
    """Store that the user applied to a posting, open or closed, and commit.

    The posting leaves the list. What the user had done with it stays, for when
    the application is deleted.

    Raises:
        NotFoundError: No posting has this id, or the resume is not one of its
            versions.
        ConflictError: The posting already has an application.
    """
    find_posting(session, posting_id)
    already = f"posting {posting_id} already has an application"
    if application_to(session, posting_id) is not None:
        raise ConflictError(already)
    _check_resume(session, posting_id, resume_version_id)
    application = ApplicationRow(job_posting_id=posting_id)
    with conflict_if_taken("uq_applications_job_posting_id", already):
        store_application(
            session,
            application,
            status=status,
            resume_version_id=resume_version_id,
            notes=notes,
        )
    session.commit()
    return application


def save_application(
    session: Session,
    application_id: int,
    *,
    status: ApplicationStatus,
    resume_version_id: int | None,
    notes: str | None,
) -> ApplicationRow:
    """Replace what an application says, and commit.

    Raises:
        NotFoundError: No application has this id, or the resume is not a
            version of its posting.
    """
    application = _application(session, application_id)
    _check_resume(session, application.job_posting_id, resume_version_id)
    store_application(
        session,
        application,
        status=status,
        resume_version_id=resume_version_id,
        notes=notes,
    )
    session.commit()
    return application


def delete_application(session: Session, application_id: int) -> None:
    """Delete an application with its history, and commit.

    Raises:
        NotFoundError: No application has this id.
    """
    session.delete(_application(session, application_id))
    session.commit()


def _application(session: Session, application_id: int) -> ApplicationRow:
    application = get_application(session, application_id)
    if application is None:
        raise NotFoundError(f"application {application_id} not found")
    return application


# The foreign key only knows that the version exists: it would take the resume
# adapted to another posting.
def _check_resume(session: Session, posting_id: int, version_id: int | None) -> None:
    if version_id is None:
        return
    version = get_version(session, version_id)
    if version is None or version.job_posting_id != posting_id:
        raise NotFoundError(f"posting {posting_id} has no resume version {version_id}")
