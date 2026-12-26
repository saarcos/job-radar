"""The exact prices are the library's, and change with it: not tested here."""

from decimal import Decimal

import pytest

from jobradar.adapters.llm.prices import LARGEST, is_largest, priced


def test_a_known_model_has_a_cost_and_says_with_which_prices():
    usage = priced("anthropic", "claude-opus-5-5", 1000, 1000)

    assert usage.cost_usd is not None
    assert usage.cost_usd > 0
    assert usage.prices_version


# The ones that the manual suggests to summarize a posting.
@pytest.mark.parametrize(
    ("provider", "model"),
    [("anthropic", "claude-sonnet-5-6"), ("openai", "gpt-6.2-sol")],
)
def test_the_models_suggested_for_a_summary_have_a_price(provider, model):
    assert priced(provider, model, 1000, 1000).cost_usd


def test_input_and_output_are_priced_apart():
    read = priced("anthropic", "claude-opus-5-5", 1000, 0).cost_usd
    written = priced("anthropic", "claude-opus-5-5", 0, 1000).cost_usd

    assert read is not None and written is not None
    assert read < written


def test_a_model_without_a_price_has_no_cost():
    usage = priced("anthropic", "some-model", 1000, 1000)

    assert (usage.tokens_in, usage.cost_usd, usage.prices_version) == (1000, None, None)


def test_a_local_model_costs_nothing():
    # Zero, and not None, which is a price nobody knows.
    usage = priced("ollama", "qwen3.5:9b", 1000, 1000)

    assert (usage.cost_usd, usage.prices_version) == (Decimal(0), None)


@pytest.mark.parametrize("provider", ["anthropic", "openai"])
def test_the_largest_model_of_each_provider_has_a_price(provider):
    # An update of the prices that drops it would hide the figure in silence.
    assert priced(provider, LARGEST[provider], 1000, 1000).cost_usd


@pytest.mark.parametrize(
    ("provider", "model", "largest"),
    [
        ("anthropic", "claude-fable-5-2", True),
        ("openai", "gpt-6.3-astra", True),
        # Dearer, so nobody is told that it is a small one.
        ("openai", "gpt-5.5-pro", True),
        ("anthropic", "claude-opus-5-5", False),
        ("anthropic", "some-model", False),
        # Its provider sells none.
        ("ollama", "qwen3.5:9b", True),
    ],
)
def test_there_is_none_to_upgrade_to_from_the_largest(provider, model, largest):
    assert is_largest(provider, model) is largest
