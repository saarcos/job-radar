from datetime import date

from sqlalchemy import CheckConstraint, Identity, text
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class ExperienceRow(Base):
    """A job the user had. What they did there is in ExperienceBulletRow.

    Attributes:
        id: Surrogate key.
        role: The user's position.
        company: Who they worked for.
        location: Where, as printed ('Remote', 'Lima').
        start_date: When it started. Resumes print month and year, so the day
            means nothing.
        end_date: When it ended, with the same precision; None if it is the
            current job.
        stack: The technologies used in this job, as printed. What an adapted
            resume claims about the job is checked against them and the job's
            bullets.
        sort_order: Position in the resume, lowest first; the id breaks ties.
    """

    __tablename__ = "experiences"
    # A current job passes: the comparison with a NULL end_date is NULL, and a
    # CHECK only rejects a row when its condition is false.
    __table_args__ = (CheckConstraint("end_date >= start_date", name="dates"),)

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    role: Mapped[str]
    company: Mapped[str]
    location: Mapped[str | None]
    start_date: Mapped[date]
    end_date: Mapped[date | None]
    stack: Mapped[list[str]] = mapped_column(server_default=text("'{}'"))
    # Not unique, here and in every facts table: moving one item would fail
    # halfway, while two of them share a position.
    sort_order: Mapped[int]
