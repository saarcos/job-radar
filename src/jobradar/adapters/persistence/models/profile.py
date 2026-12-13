from typing import Any

from sqlalchemy import CheckConstraint, Text, text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.language import Language


class ProfileRow(Base):
    """Who the user is: the top of the resume. At most one row.

    No migration seeds it: no row means the user has not filled in their
    resume yet.

    Attributes:
        id: Always 1, so a second profile cannot be inserted.
        full_name: The user's name.
        headline: The line under the name, used when a resume is not adapted
            to a posting.
        location: Where the user lives, as printed ('Lima, Peru'). The
            prefilter reads SearchProfileRow.country instead.
        email: Contact email.
        phone: Contact phone, as printed.
        links: Links to print, in order, each {"label": ..., "url": ...}.
        facts_language: The language the user writes their facts in. No
            default: only the user knows it.
        summary: The opening paragraph, used when a resume is not adapted to
            a posting.
    """

    __tablename__ = "profile"
    __table_args__ = (
        CheckConstraint("id = 1", name="single_row"),
        # The values of domain.language.Language.
        CheckConstraint("facts_language IN ('es', 'en')", name="facts_language"),
    )

    # autoincrement=False: an integer primary key would get a sequence, whose
    # second value the CHECK rejects.
    id: Mapped[int] = mapped_column(
        primary_key=True, autoincrement=False, server_default=text("1")
    )
    full_name: Mapped[str]
    headline: Mapped[str]
    location: Mapped[str]
    email: Mapped[str]
    phone: Mapped[str | None]
    links: Mapped[list[dict[str, Any]]] = mapped_column(
        JSONB, server_default=text("'[]'")
    )
    # Language for mypy, text for Postgres: see JobPostingRow.language.
    facts_language: Mapped[Language] = mapped_column(Text)
    summary: Mapped[str | None]
