"""What the language models have cost."""

from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.llm_calls import (
    ModelSpend,
    spend_by_model,
)


@dataclass(frozen=True)
class Spend:
    """What every recorded call adds up to, at the price of its day.

    An estimate: the bill is the provider's.

    Attributes:
        cost_usd: What the calls with a known price add up to.
        calls: The attempts of a model to answer, also those that failed.
        unpriced_calls: How many of them cost_usd leaves out.
        generations: How many of them gave a usable answer.
        average_cost_usd: The whole cost over the generations, so a failed call
            raises it. None with no generation, or if a price is missing.
        by_model: The same, for each model.
    """

    cost_usd: Decimal
    calls: int
    unpriced_calls: int
    generations: int
    average_cost_usd: Decimal | None
    by_model: list[ModelSpend]


def get_spend(session: Session) -> Spend:
    by_model = spend_by_model(session)
    cost = sum((line.cost_usd for line in by_model), Decimal(0))
    unpriced = sum(line.unpriced_calls for line in by_model)
    generations = sum(line.generations for line in by_model)
    return Spend(
        cost_usd=cost,
        calls=sum(line.calls for line in by_model),
        unpriced_calls=unpriced,
        generations=generations,
        average_cost_usd=(
            round(cost / generations, 6) if generations and not unpriced else None
        ),
        by_model=by_model,
    )
