from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Text, func
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.entities import ApplicationStatus

# The values of domain.entities.ApplicationStatus. Written once for the two
# tables that store one: a status the history refused could not be set.
STATUS_CHECK = (
    "status IN ('applied', 'screening', 'interview', 'rejected', 'offer', 'ghosted')"
)


class ApplicationStatusChangeRow(Base):
    """A status an application got, and when. Never changed once stored.

    Attributes:
        id: Surrogate key; a higher one is a later change.
        application_id: The application. Deleting it deletes its history.
        status: The status it got; the first one is that it was recorded with.
        changed_at: When the user said so.
    """

    __tablename__ = "application_status_changes"
    __table_args__ = (CheckConstraint(STATUS_CHECK, name="status"),)

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    application_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("applications.id", ondelete="CASCADE")
    )
    # ApplicationStatus for mypy, text for Postgres: see JobPostingRow.language.
    status: Mapped[ApplicationStatus] = mapped_column(Text)
    changed_at: Mapped[datetime] = mapped_column(server_default=func.now())
