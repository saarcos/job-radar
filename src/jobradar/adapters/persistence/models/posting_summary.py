from datetime import datetime

from sqlalchemy import BigInteger, ForeignKey, func
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base


class PostingSummaryRow(Base):
    """What a model read in a posting, the last time it was asked.

    It is only shown while the posting keeps the text it was made from: see
    current_summary().

    Attributes:
        job_posting_id: The posting. Each one has a single summary.
        work: What the person would do.
        requirements: What it asks for, the hardest to meet first.
        conditions: The terms that could make someone turn it down.
        model: The model that wrote it.
        prompt_version: The prompt it was given.
        text_sha256: The digest of the description it read.
        created_at: When it was written.
    """

    __tablename__ = "posting_summaries"

    job_posting_id: Mapped[int] = mapped_column(
        BigInteger, ForeignKey("job_postings.id"), primary_key=True, autoincrement=False
    )
    work: Mapped[str]
    requirements: Mapped[list[str]]
    conditions: Mapped[list[str]]
    model: Mapped[str]
    prompt_version: Mapped[str]
    text_sha256: Mapped[str]
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
