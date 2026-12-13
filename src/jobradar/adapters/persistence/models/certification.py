from datetime import date

from sqlalchemy import Identity
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class CertificationRow(Base):
    """A certification of the user's.

    Attributes:
        id: Surrogate key.
        name: The certification's name.
        issuer: Who issued it.
        issued_date: When, read as month and year; None if the user leaves it
            out.
        url: Link to verify it.
        sort_order: Position in the resume, lowest first; the id breaks ties.
    """

    __tablename__ = "certifications"

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    name: Mapped[str]
    issuer: Mapped[str]
    issued_date: Mapped[date | None]
    url: Mapped[str | None]
    sort_order: Mapped[int]
