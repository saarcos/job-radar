"""What the language models have cost."""

from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.orm import Session

from jobradar.adapters.llm.prices import LARGEST, is_largest, priced
from jobradar.adapters.persistence.repositories.llm_calls import (
    TaskSpend,
    spend_by_task,
    tokens_by_call,
)
from jobradar.ports.llm import LLMProvider


@dataclass(frozen=True)
class LargerModel:
    """The largest model of the provider that is set up, and what it would cost.

    Attributes:
        model: The model, as the API names it.
        cost_usd: The billed calls for resumes, failed ones included, at its
            price of today. It is a guess: it would not write the same. None
            with no calls, or if it is no more than what they cost.
    """

    model: str
    cost_usd: Decimal | None


@dataclass(frozen=True)
class Spend:
    """What every billed call adds up to, at the price of its day.

    An estimate: the bill is the provider's. A local model is only in by_task:
    its calls are free, and would lower the average of the ones that are paid.

    Attributes:
        cost_usd: What the calls with a known price add up to.
        calls: The attempts of a model to answer, also those that failed.
        unpriced_calls: How many of them cost_usd leaves out.
        generations: How many of them gave a usable answer.
        resumes: How many of those were a resume adapted to a posting.
        average_resume_usd: What the calls for resumes cost over the resumes, so
            a failed one raises it. None with no resume, or if the price of one
            of those calls is missing.
        by_task: The same, for each task and model, the local ones too.
        larger_model: The one to upgrade to; None if there is none larger than
            the one that is set up, or if that one is local.
    """

    cost_usd: Decimal
    calls: int
    unpriced_calls: int
    generations: int
    resumes: int
    average_resume_usd: Decimal | None
    by_task: list[TaskSpend]
    larger_model: LargerModel | None


def get_spend(session: Session, provider: LLMProvider, model: str) -> Spend:
    """What was spent, and what a larger model than this one would have cost.

    Args:
        provider: That of the model that adapts the resumes.
        model: The model that adapts the resumes, which may not have been called yet.
    """
    by_task = spend_by_task(session)
    billed = [line for line in by_task if not line.local]
    adapting = [line for line in billed if line.task == "resume"]
    resumes = sum(line.generations for line in adapting)
    resumes_cost = _cost(adapting)
    known = not any(line.unpriced_calls for line in adapting)
    return Spend(
        cost_usd=_cost(billed),
        calls=sum(line.calls for line in billed),
        unpriced_calls=sum(line.unpriced_calls for line in billed),
        generations=sum(line.generations for line in billed),
        resumes=resumes,
        average_resume_usd=(
            round(resumes_cost / resumes, 6) if resumes and known else None
        ),
        by_task=by_task,
        larger_model=(
            None
            if is_largest(provider, model)
            else _larger(session, provider, resumes_cost)
        ),
    )


def _cost(lines: list[TaskSpend]) -> Decimal:
    return sum((line.cost_usd for line in lines), Decimal(0))


def _larger(session: Session, provider: LLMProvider, spent: Decimal) -> LargerModel:
    model = LARGEST[provider]
    # Each call by itself: a long one can cost more per token.
    costs = [
        priced(provider, model, read, written).cost_usd
        for read, written in tokens_by_call(session, "resume")
    ]
    cost = round(sum((cost for cost in costs if cost is not None), Decimal(0)), 6)
    known = None not in costs and cost > spent
    return LargerModel(model, cost if known else None)
