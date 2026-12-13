from sqlalchemy import Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.adapters.persistence.models.month import Month


class EducationRow(Base):
    """A degree of the user's, finished or not.

    Attributes:
        id: Surrogate key.
        degree: The degree's name.
        institution: Who gives it.
        location: Where, as printed.
        graduation_date: The month the user graduated, as '2024-05'; None if
            they have not finished.
        sort_order: Position in the resume, lowest first; the id breaks ties.
    """

    __tablename__ = "education"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    degree: Mapped[str]
    institution: Mapped[str]
    location: Mapped[str | None]
    graduation_date: Mapped[str | None] = mapped_column(Month)
    sort_order: Mapped[int]
