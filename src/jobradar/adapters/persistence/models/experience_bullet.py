from sqlalchemy import ForeignKey, Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class ExperienceBulletRow(Base):
    """One thing the user did in a job.

    A row of its own, not a line in a longer text: every bullet of an adapted
    resume names the bullet it rewrites ("exp:12"), and is checked against it.

    Attributes:
        id: Surrogate key. Postgres never gives a deleted bullet's id to
            another one.
        experience_id: The job. Deleting it deletes its bullets.
        text: The bullet, as the user wrote it.
        sort_order: Position within the job, lowest first; the id breaks ties.
    """

    __tablename__ = "experience_bullets"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    experience_id: Mapped[int] = mapped_column(
        ForeignKey("experiences.id", ondelete="CASCADE")
    )
    text: Mapped[str]
    sort_order: Mapped[int]
