from datetime import datetime
from typing import NamedTuple

from sqlalchemy import exists, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    ApplicationStatusChangeRow,
    JobPostingRow,
)
from jobradar.domain.entities import ApplicationStatus


class ApplicationSummary(NamedTuple):
    """An application, with what identifies its posting.

    Attributes:
        id: The application's.
        job_posting_id: The posting applied to.
        title: The posting's.
        company: The posting's.
        is_open: Whether some source still lists the posting.
        status: How the application is going.
        applied_at: When the user applied.
        resume_version_id: The resume that was sent; None if none was recorded.
    """

    id: int
    job_posting_id: int
    title: str
    company: str
    is_open: bool
    status: ApplicationStatus
    applied_at: datetime
    resume_version_id: int | None


def get_application(session: Session, application_id: int) -> ApplicationRow | None:
    return session.get(ApplicationRow, application_id)


def application_to(session: Session, job_posting_id: int) -> ApplicationRow | None:
    """The application to a posting; None if the user has not applied."""
    query = select(ApplicationRow).where(
        ApplicationRow.job_posting_id == job_posting_id
    )
    return session.scalar(query)


def all_applications(session: Session) -> list[ApplicationSummary]:
    """Every application, the latest first, whatever became of its posting.

    Only the columns shown: a description is several KB per posting.
    """
    query = (
        select(
            ApplicationRow.id,
            ApplicationRow.job_posting_id,
            JobPostingRow.title,
            JobPostingRow.company,
            JobPostingRow.is_open,
            ApplicationRow.status,
            ApplicationRow.applied_at,
            ApplicationRow.resume_version_id,
        )
        .join(JobPostingRow, JobPostingRow.id == ApplicationRow.job_posting_id)
        .order_by(ApplicationRow.applied_at.desc(), ApplicationRow.id.desc())
    )
    return [ApplicationSummary(*row) for row in session.execute(query)]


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
