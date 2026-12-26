from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    ForeignKey,
    Identity,
    Numeric,
    Text,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.ports.llm import LLMTask


class LLMCallRow(Base):
    """One attempt of a model to answer, as it was billed.

    A call that another model had to retry leaves a row for each. Neither the
    prompt nor the answer is kept.

    Attributes:
        id: Surrogate key.
        created_at: When it was recorded.
        task: What it was for.
        model: The model, as the API names it.
        job_posting_id: The posting it was made for; None if it was for none.
        tokens_in: Tokens read.
        tokens_out: Tokens written, reasoning included.
        cost_usd: What it cost at the price of that day; None if the model had
            no known price, and 0 if it ran on the user's computer.
        prices_version: The version of genai-prices that gave the price; None
            without a price.
        error: Why it gave no usable answer; None if it did.
    """

    __tablename__ = "llm_calls"
    __table_args__ = (
        # The values of ports.llm.LLMTask.
        CheckConstraint(
            "task IN ('resume', 'import', 'summary', 'interest')", name="task"
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    created_at: Mapped[datetime] = mapped_column(server_default=func.now())
    # LLMTask for mypy, text for Postgres: see JobPostingRow.language.
    task: Mapped[LLMTask] = mapped_column(Text)
    model: Mapped[str]
    job_posting_id: Mapped[int | None] = mapped_column(
        BigInteger, ForeignKey("job_postings.id")
    )
    tokens_in: Mapped[int]
    tokens_out: Mapped[int]
    cost_usd: Mapped[Decimal | None] = mapped_column(Numeric(12, 6))
    prices_version: Mapped[str | None]
    error: Mapped[str | None]
