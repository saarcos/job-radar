from datetime import date

from sqlalchemy import Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class EducationRow(Base):
    """A degree of the user's, finished or not.

    Attributes:
        id: Surrogate key.
        degree: The degree's name.
        institution: Who gives it.
        location: Where, as printed.
        graduation_date: When the user graduated, read as month and year; None
            if they have not finished.
        sort_order: Position in the resume, lowest first; the id breaks ties.
    """

    __tablename__ = "education"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    degree: Mapped[str]
    institution: Mapped[str]
    location: Mapped[str | None]
    graduation_date: Mapped[date | None]
    sort_order: Mapped[int]
