"""The exact prices are the library's, and change with it: not tested here."""

from jobradar.adapters.llm.prices import priced


def test_a_known_model_has_a_cost_and_says_with_which_prices():
    usage = priced("anthropic", "claude-opus-5-5", 1000, 1000)

    assert usage.cost_usd is not None
    assert usage.cost_usd > 0
    assert usage.prices_version


def test_input_and_output_are_priced_apart():
    read = priced("anthropic", "claude-opus-5-5", 1000, 0).cost_usd
    written = priced("anthropic", "claude-opus-5-5", 0, 1000).cost_usd

    assert read is not None and written is not None
    assert read < written


def test_a_model_without_a_price_has_no_cost():
    usage = priced("anthropic", "some-model", 1000, 1000)

    assert (usage.tokens_in, usage.cost_usd, usage.prices_version) == (1000, None, None)
