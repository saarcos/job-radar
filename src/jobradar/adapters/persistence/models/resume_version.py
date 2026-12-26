from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Identity, Text, func
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.language import Language


class ResumeVersionRow(Base):
    """A resume generated for a posting, kept as it was.

    Generating one again for the same posting and language adds a row: the
    current one is the one with the highest id, and the ones before it stay,
    because the user may have sent one of them.

    Attributes:
        id: Surrogate key.
        job_posting_id: The posting it was adapted to; None for a resume that
            is not adapted to any.
        language: The language it is written in, not the language of the
            facts.
        content_json: The resume itself, as the LLM returned it or as the user
            left it after editing. Its jobs are the ones printed, in their
            order, and the LLM chooses neither.
        facts_json: The facts it was generated from, copied: editing or
            deleting a fact later does not change this resume, and it is
            always validated against what the LLM was given. The bullets the
            user adds to this resume are here too, marked as added.
        validation_json: What the validator found; None if it has not run.
        model: The LLM that wrote it; None if none did.
        prompt_version: The prompt it was given; None if there was none.
        created_at: When it was generated.
        edited_at: When the user last edited it by hand; None if never.
    """

    __tablename__ = "resume_versions"
    __table_args__ = (
        # The values of domain.language.Language.
        CheckConstraint("language IN ('es', 'en')", name="language"),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    job_posting_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("job_postings.id")
    )
    # Language for mypy, text for Postgres: see JobPostingRow.language.
    language: Mapped[Language] = mapped_column(Text)
    content_json: Mapped[dict[str, Any]]
    facts_json: Mapped[dict[str, Any]]
    # none_as_null: otherwise None is stored as the JSON value null, which
    # "IS NULL" does not match.
    validation_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB(none_as_null=True)
    )
    model: Mapped[str | None]
    prompt_version: Mapped[str | None]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    edited_at: Mapped[datetime | None]
