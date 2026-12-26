"""How calls to a model are recorded (IMPLEMENTATION.md §2.2).

On a migrated database. Nothing is committed, so closing the session undoes
it.
"""

from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import LLMCallRow
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.ports.llm import LLMUsage


def stored(session: Session) -> list[LLMCallRow]:
    return list(session.scalars(select(LLMCallRow).order_by(LLMCallRow.id)))


def test_a_call_is_stored_with_what_it_cost(session: Session):
    usage = LLMUsage("claude-opus-5-5", 3200, 1500, Decimal("0.0428"), "0.4.0")

    add_calls(session, "resume", None, [usage])

    (call,) = stored(session)
    assert (call.model, call.tokens_in, call.tokens_out) == (
        "claude-opus-5-5",
        3200,
        1500,
    )
    assert (call.cost_usd, call.prices_version) == (Decimal("0.0428"), "0.4.0")
    assert (call.task, call.job_posting_id) == ("resume", None)
    assert call.error is None
    assert call.created_at is not None


def test_a_model_without_a_price_leaves_the_cost_empty(session: Session):
    add_calls(session, "resume", None, [LLMUsage("some-model", 10, 10, None, None)])

    (call,) = stored(session)
    assert (call.cost_usd, call.prices_version) == (None, None)


def test_every_attempt_of_a_call_was_for_the_same_task(session: Session):
    attempts = [LLMUsage(model, 10, 10, None, None) for model in ("one", "two")]

    add_calls(session, "import", None, attempts)

    assert [call.task for call in stored(session)] == ["import", "import"]


def test_the_error_is_of_the_last_attempt_and_the_others_were_declined(
    session: Session,
):
    attempts = [
        LLMUsage("claude-opus-5-5", 10, 0, None, None),
        LLMUsage("claude-opus-4-8", 10, 5, None, None),
    ]

    add_calls(session, "resume", None, attempts, error="the answer was cut short")

    assert [call.error for call in stored(session)] == [
        "declined, another model was tried",
        "the answer was cut short",
    ]
