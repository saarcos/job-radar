"""GET /api/spend, against a real Postgres."""

from decimal import Decimal

import pytest

from jobradar.adapters.llm.prices import priced
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.api.main import app
from jobradar.config import Settings, get_settings
from jobradar.ports.llm import LLMUsage


@pytest.fixture(autouse=True)
def set_up():
    """Set up a model, whatever .env says: Opus, unless the test asks for another."""

    def model(name: str) -> None:
        settings = Settings(
            _env_file=None, database_url="postgresql://u:p@h/db", llm_model=name
        )
        app.dependency_overrides[get_settings] = lambda: settings

    model("anthropic:claude-opus-5-5")
    yield model
    app.dependency_overrides.pop(get_settings, None)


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
        "resumes": 0,
        "average_resume_usd": None,
        "by_task": [],
        "larger_model": {"model": "claude-fable-5-2", "cost_usd": None},
    }


def test_every_task_and_model_adds_up_exactly(client, session, set_up):
    set_up("anthropic:claude-fable-5-2")
    # As floats, 0.1 and 0.2 add up to 0.30000000000000004.
    add_calls(session, "resume", None, [usage("model-b", "0.1")])
    add_calls(session, "resume", None, [usage("model-a", "0.05")])
    add_calls(session, "resume", None, [usage("model-b", "0.2")])
    session.commit()

    assert spend(client) == {
        "cost_usd": "0.350000",
        "calls": 3,
        "unpriced_calls": 0,
        "generations": 3,
        "resumes": 3,
        "average_resume_usd": "0.116667",
        "by_task": [
            {
                "task": "resume",
                "model": "model-a",
                "calls": 1,
                "unpriced_calls": 0,
                "generations": 1,
                "tokens_in": 1000,
                "tokens_out": 200,
                "cost_usd": "0.050000",
                "local": False,
            },
            {
                "task": "resume",
                "model": "model-b",
                "calls": 2,
                "unpriced_calls": 0,
                "generations": 2,
                "tokens_in": 2000,
                "tokens_out": 400,
                "cost_usd": "0.300000",
                "local": False,
            },
        ],
        "larger_model": None,
    }


def test_a_failed_call_is_paid_for_but_generates_nothing(client, session):
    add_calls(session, "resume", None, [usage("model-a", "0.07")])
    add_calls(session, "resume", None, [usage("model-a", "0.03")], error="cut short")
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["generations"]) == (2, 1)
    # All that was spent to get that one.
    assert answer["cost_usd"] == answer["average_resume_usd"] == "0.100000"


def test_only_resumes_count_for_the_price_of_a_resume(client, session):
    add_calls(session, "import", None, [usage("model-a", "0.10")])
    add_calls(session, "resume", None, [usage("model-a", "0.07")])
    add_calls(session, "summary", None, [usage("model-a", "0.01")])
    # Not even one whose price is not known.
    add_calls(session, "summary", None, [usage("model-x", None)])
    session.commit()

    answer = spend(client)

    assert (answer["cost_usd"], answer["generations"]) == ("0.180000", 4)
    assert (answer["resumes"], answer["average_resume_usd"]) == (1, "0.070000")
    assert [(line["task"], line["model"]) for line in answer["by_task"]] == [
        ("import", "model-a"),
        ("resume", "model-a"),
        ("summary", "model-a"),
        ("summary", "model-x"),
    ]


def test_no_resume_has_an_average_before_the_first_one(client, session):
    add_calls(session, "summary", None, [usage("model-a", "0.01")])
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["resumes"]) == (1, 0)
    assert answer["average_resume_usd"] is None
    assert answer["larger_model"]["cost_usd"] is None


def test_a_call_that_another_model_retried_is_two_calls_and_one_generation(
    client, session
):
    add_calls(
        session, "resume", None, [usage("model-a", "0.01"), usage("model-b", "0.02")]
    )
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["generations"]) == (2, 1)
    assert [(line["model"], line["generations"]) for line in answer["by_task"]] == [
        ("model-a", 0),
        ("model-b", 1),
    ]


def test_a_call_with_no_known_price_is_counted_apart(client, session):
    add_calls(session, "resume", None, [usage("model-a", "0.07")])
    add_calls(session, "resume", None, [usage("model-x", None)])
    session.commit()

    answer = spend(client)

    assert (answer["cost_usd"], answer["calls"]) == ("0.070000", 2)
    assert answer["unpriced_calls"] == 1
    # 0.035 would count the other one as free.
    assert answer["average_resume_usd"] is None
    assert answer["by_task"][1]["cost_usd"] == "0"


def larger(client) -> Decimal | None:
    cost = spend(client)["larger_model"]["cost_usd"]
    return None if cost is None else Decimal(cost)


def test_a_larger_model_would_have_cost_every_resume_at_its_price(client, session):
    add_calls(session, "resume", None, [usage("claude-opus-5-5", "0.001")])
    # Of another model, and failed: it was paid for too.
    add_calls(
        session, "resume", None, [usage("claude-haiku-5-5", "0.001")], error="cut short"
    )
    # For something else: no larger model is offered for it.
    add_calls(session, "import", None, [usage("claude-opus-5-5", "0.001")])
    add_calls(session, "summary", None, [usage("claude-opus-5-5", "0.001")])
    session.commit()

    one = priced("anthropic", "claude-fable-5-2", 1000, 200).cost_usd

    assert larger(client) == 2 * one


def test_each_call_is_priced_by_itself(client, session, set_up):
    set_up("openai:gpt-6.2-sol")
    calls = [LLMUsage("gpt-6.2-sol", 200_000, 100, Decimal("0.01"), "0.4.0")] * 2
    for call in calls:
        add_calls(session, "resume", None, [call])
    session.commit()

    one = priced("openai", "gpt-6.3-astra", 200_000, 100).cost_usd
    together = priced("openai", "gpt-6.3-astra", 400_000, 200).cost_usd

    # Together they would be one long call, which costs more per token.
    assert larger(client) == 2 * one < together


def test_a_larger_model_that_would_have_cost_no_more_has_no_figure(client, session):
    add_calls(session, "resume", None, [usage("model-a", "99")])
    session.commit()

    assert larger(client) is None


def test_a_larger_model_is_compared_with_what_the_resumes_cost(client, session):
    add_calls(session, "resume", None, [usage("claude-opus-5-5", "0.001")])
    # Dearer than the resume on any model, and it has nothing to do with it.
    add_calls(session, "import", None, [usage("model-a", "99")])
    session.commit()

    assert larger(client) == priced("anthropic", "claude-fable-5-2", 1000, 200).cost_usd


def test_a_local_model_is_listed_and_counts_for_nothing_else(client, session):
    add_calls(session, "resume", None, [usage("claude-opus-5-5", "0.07")])
    session.commit()
    before = spend(client)
    local = priced("ollama", "qwen3.5:9b", 1000, 200)
    add_calls(session, "resume", None, [local])
    add_calls(session, "resume", None, [local], error="cut short")
    session.commit()

    after = spend(client)

    # Free, it would lower the average and hand out stamps.
    assert after["by_task"].pop() == {
        "task": "resume",
        "model": "qwen3.5:9b",
        "calls": 2,
        "unpriced_calls": 0,
        "generations": 1,
        "tokens_in": 2000,
        "tokens_out": 400,
        "cost_usd": "0.000000",
        "local": True,
    }
    assert after == before


def test_with_only_local_calls_nothing_was_paid_for(client, session):
    add_calls(session, "resume", None, [priced("ollama", "qwen3.5:9b", 1000, 200)])
    session.commit()

    answer = spend(client)

    assert (answer["calls"], answer["generations"]) == (0, 0)
    assert answer["average_resume_usd"] is None
    assert answer["larger_model"]["cost_usd"] is None


def test_a_call_that_was_billed_at_zero_is_not_local(client, session):
    add_calls(session, "resume", None, [priced("anthropic", "claude-opus-5-5", 0, 0)])
    session.commit()

    assert spend(client)["by_task"][0]["local"] is False


def test_no_larger_model_is_offered_to_who_adapts_with_a_local_one(client, set_up):
    set_up("ollama:qwen3.5:9b")

    assert spend(client)["larger_model"] is None
