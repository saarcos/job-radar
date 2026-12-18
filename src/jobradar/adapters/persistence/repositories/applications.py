from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    ApplicationStatusChangeRow,
)
from jobradar.domain.entities import ApplicationStatus


def get_application(session: Session, application_id: int) -> ApplicationRow | None:
    return session.get(ApplicationRow, application_id)


def application_to(session: Session, job_posting_id: int) -> ApplicationRow | None:
    """The application to a posting; None if the user has not applied."""
    query = select(ApplicationRow).where(
        ApplicationRow.job_posting_id == job_posting_id
    )
    return session.scalar(query)


def was_sent(session: Session, resume_version_id: int) -> bool:
    """Whether an application says that this resume is the one sent."""
    sent = exists().where(ApplicationRow.resume_version_id == resume_version_id)
    return session.scalar(select(sent)) is True


def store_application(
    session: Session,
    application: ApplicationRow,
    *,
    status: ApplicationStatus,
    resume_version_id: int | None,
    notes: str | None,
) -> None:
    """Store an application, new or not, with these values.

    The only thing that sets a status: one that is not the status it had, as
    the first one is, goes into its history too.
    """
    if application.status != status:
        application.status = status
        application.history.append(ApplicationStatusChangeRow(status=status))
    application.resume_version_id = resume_version_id
    application.notes = notes
    session.add(application)
    session.flush()
