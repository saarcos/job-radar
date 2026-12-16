from collections.abc import Sequence

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import LLMCallRow
from jobradar.ports.llm import LLMUsage


def add_calls(
    session: Session,
    job_posting_id: int | None,
    usage: Sequence[LLMUsage],
    error: str | None = None,
) -> None:
    """Record the attempts of one call to a model.

    Does not commit. A call that failed is billed too: commit it before the
    error goes on.

    Args:
        usage: The attempts, in order: only the last one could answer.
        error: Why the call gave no usable answer; None if it did.
    """
    for place, attempt in enumerate(usage, start=1):
        session.add(
            LLMCallRow(
                model=attempt.model,
                job_posting_id=job_posting_id,
                tokens_in=attempt.tokens_in,
                tokens_out=attempt.tokens_out,
                cost_usd=attempt.cost_usd,
                prices_version=attempt.prices_version,
                error=error
                if place == len(usage)
                else "declined, another model was tried",
            )
        )
    session.flush()
