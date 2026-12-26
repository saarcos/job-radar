from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import and_, func, not_, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import LLMCallRow
from jobradar.ports.llm import LLMTask, LLMUsage


@dataclass(frozen=True)
class TaskSpend:
    """What one model has cost in one task, over all its recorded calls.

    Attributes:
        task: What the calls were for.
        model: The model, as the API names it.
        calls: Its attempts to answer, also those that failed.
        unpriced_calls: How many of them had no known price.
        generations: How many of them gave a usable answer.
        tokens_in: Tokens read.
        tokens_out: Tokens written, reasoning included.
        cost_usd: What the calls with a price add up to.
        local: Whether it runs on the user's computer, where nothing is paid.
    """

    task: LLMTask
    model: str
    calls: int
    unpriced_calls: int
    generations: int
    tokens_in: int
    tokens_out: int
    cost_usd: Decimal
    local: bool


# As priced() leaves them: a call that was billed says with which prices, also
# if it came to nothing.
_LOCAL = and_(
    func.coalesce(LLMCallRow.cost_usd == 0, False),
    LLMCallRow.prices_version.is_(None),
)


def spend_by_task(session: Session) -> list[TaskSpend]:
    """Each task that ever called a model, once for each model, by name."""
    row = LLMCallRow
    query = (
        select(
            row.task,
            row.model,
            func.count(),
            func.count().filter(row.cost_usd.is_(None)),
            func.count().filter(row.error.is_(None)),
            func.sum(row.tokens_in),
            func.sum(row.tokens_out),
            func.sum(func.coalesce(row.cost_usd, 0)),
            func.bool_and(_LOCAL),
        )
        .group_by(row.task, row.model)
        .order_by(row.task, row.model)
    )
    return [TaskSpend(*line) for line in session.execute(query)]


def tokens_by_call(session: Session, task: LLMTask) -> Sequence[tuple[int, int]]:
    """What each billed call for a task read and wrote, whichever its model."""
    query = select(LLMCallRow.tokens_in, LLMCallRow.tokens_out).where(
        LLMCallRow.task == task, not_(_LOCAL)
    )
    return [(read, written) for read, written in session.execute(query)]


def spent_on(session: Session, job_posting_id: int) -> Decimal | None:
    """What the calls for a posting add up to, also those that failed.

    None if one of them has no known price: the rest is not what it cost.
    """
    row = LLMCallRow
    query = select(
        func.sum(row.cost_usd),
        func.count().filter(row.cost_usd.is_(None)),
    ).where(row.job_posting_id == job_posting_id)
    cost, unpriced = session.execute(query).one()
    return None if unpriced else cost or Decimal(0)


def add_calls(
    session: Session,
    task: LLMTask,
    job_posting_id: int | None,
    usage: Sequence[LLMUsage],
    error: str | None = None,
) -> None:
    """Record the attempts of one call to a model.

    Does not commit. A call that failed is billed too: commit it before the
    error goes on.

    Args:
        task: What the call was for.
        job_posting_id: The posting it was for; None if it was for none.
        usage: The attempts, in order: only the last one could answer.
        error: Why the call gave no usable answer; None if it did.
    """
    for place, attempt in enumerate(usage, start=1):
        session.add(
            LLMCallRow(
                task=task,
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
