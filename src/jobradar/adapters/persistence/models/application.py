from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Text, func
from sqlalchemy.orm import Mapped, mapped_column, relationship

from jobradar.adapters.persistence.models.application_status_change import (
    STATUS_CHECK,
    ApplicationStatusChangeRow,
)
from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.entities import ApplicationStatus


class ApplicationRow(Base):
    """The user's application to one posting.

    A posting with an application cannot be deleted; postings are never
    deleted anyway, they are closed.

    Attributes:
        id: Surrogate key.
        job_posting_id: The posting applied to; at most one application per
            posting.
        resume_version_id: The resume that was sent, a row of resume_versions;
            None if none was recorded.
        status: 'applied', 'screening', 'interview', 'rejected', 'offer' or
            'ghosted'. Set only by repositories/applications.py, which adds
            each change to the history.
        applied_at: When the user applied.
        notes: The user's notes.
        history: Every status it has had, the oldest first.
    """

    __tablename__ = "applications"
    __table_args__ = (CheckConstraint(STATUS_CHECK, name="status"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    job_posting_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("job_postings.id"), unique=True
    )
    # No ON DELETE: a resume that was sent cannot be deleted.
    resume_version_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("resume_versions.id")
    )
    # ApplicationStatus for mypy, text for Postgres: see JobPostingRow.language.
    status: Mapped[ApplicationStatus] = mapped_column(Text)
    applied_at: Mapped[datetime] = mapped_column(server_default=func.now())
    notes: Mapped[str | None]

    # passive_deletes: see ExperienceRow.bullets.
    history: Mapped[list[ApplicationStatusChangeRow]] = relationship(
        order_by=ApplicationStatusChangeRow.id,
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
