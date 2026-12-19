"""GET /api/spend, against a real Postgres."""

from decimal import Decimal

from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.ports.llm import LLMUsage


def usage(model: str, cost: str | None) -> LLMUsage:
    """An attempt of 1000 tokens read and 200 written, at that cost."""
    if cost is None:
        return LLMUsage(model, 1000, 200, None, None)
    return LLMUsage(model, 1000, 200, Decimal(cost), "0.4.0")


def spend(client):
    response = client.get("/api/spend")
    assert response.status_code == 200, response.text
    return response.json()


def test_nothing_is_spent_before_the_first_call(client):
    assert spend(client) == {
        "cost_usd": "0",
        "calls": 0,
        "unpriced_calls": 0,
        "generations": 0,
        "average_cost_usd": None,
        "by_model": [],
    }


def test_every_model_adds_up_exactly(client, session):
    # As floats, 0.1 and 0.2 add up to 0.30000000000000004.
    add_calls(session, None, [usage("model-b", "0.1")])
    add_calls(session, None, [usage("model-a", "0.05")])
    add_calls(session, None, [usage("model-b", "0.2")])
    session.commit()

    assert spend(client) == {
        "cost_usd": "0.350000",
        "calls": 3,
        "unpriced_calls": 0,
        "generations": 3,
        "average_cost_usd": "0.116667",
        "by_model": [
            {
                "model": "model-a",
                "calls": 1,
                "unpriced_calls": 0,
                "generations": 1,
                "tokens_in": 1000,
                "tokens_out": 200,
                "cost_usd": "0.050000",
            },
            {
                "model": "model-b",
                "calls": 2,
                "unpriced_calls": 0,
                "generations": 2,
                "tokens_in": 2000,
                "tokens_out": 400,
                "cost_usd": "0.300000",
            },
        ],
    }


def test_a_failed_call_is_paid_for_but_generates_nothing(client, session):
    add_calls(session, None, [usage("model-a", "0.07")])
    add_calls(session, None, [usage("model-a", "0.03")], error="cut short")
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["generations"]) == (2, 1)
    # All that was spent to get that one.
    assert answer["cost_usd"] == answer["average_cost_usd"] == "0.100000"


def test_a_call_that_another_model_retried_is_two_calls_and_one_generation(
    client, session
):
    add_calls(session, None, [usage("model-a", "0.01"), usage("model-b", "0.02")])
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["generations"]) == (2, 1)
    assert [(line["model"], line["generations"]) for line in answer["by_model"]] == [
        ("model-a", 0),
        ("model-b", 1),
    ]


def test_a_call_with_no_known_price_is_counted_apart(client, session):
    add_calls(session, None, [usage("model-a", "0.07")])
    add_calls(session, None, [usage("model-x", None)])
    session.commit()

    answer = spend(client)

    assert (answer["cost_usd"], answer["calls"]) == ("0.070000", 2)
    assert answer["unpriced_calls"] == 1
    # 0.035 would count the other one as free.
    assert answer["average_cost_usd"] is None
    assert answer["by_model"][1]["cost_usd"] == "0"
