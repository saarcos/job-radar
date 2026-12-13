from sqlalchemy import CheckConstraint, Identity, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from jobradar.adapters.persistence.models.base import Base
from jobradar.adapters.persistence.models.experience_bullet import ExperienceBulletRow
from jobradar.adapters.persistence.models.month import Month


class ExperienceRow(Base):
    """A job the user had. What they did there is in ExperienceBulletRow.

    Attributes:
        id: Surrogate key.
        role: The user's position.
        company: Who they worked for.
        location: Where, as printed ('Remote', 'Lima').
        start_date: The month it started, as '2024-05'.
        end_date: The month it ended; None if it is the current job.
        stack: The technologies used in this job, as printed. What an adapted
            resume claims about the job is checked against them and the job's
            bullets.
        sort_order: Position in the resume, lowest first; the id breaks ties.
        bullets: What the user did in it, in order.
    """

    __tablename__ = "experiences"
    # A current job passes: the comparison with a NULL end_date is NULL, and a
    # CHECK only rejects a row when its condition is false.
    __table_args__ = (CheckConstraint("end_date >= start_date", name="dates"),)

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    role: Mapped[str]
    company: Mapped[str]
    location: Mapped[str | None]
    start_date: Mapped[str] = mapped_column(Month)
    end_date: Mapped[str | None] = mapped_column(Month)
    stack: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    # Not unique, here and in every facts table: moving one item would fail
    # halfway, while two of them share a position.
    sort_order: Mapped[int]

    # delete-orphan: giving the job another list deletes the bullets it had.
    # passive_deletes: deleting the job leaves its bullets to ON DELETE CASCADE.
    bullets: Mapped[list[ExperienceBulletRow]] = relationship(
        order_by=(ExperienceBulletRow.sort_order, ExperienceBulletRow.id),
        cascade="all, delete-orphan",
        passive_deletes=True,
    )
