"""What a call to a model costs, with the list prices of genai-prices.

The prices come inside the package and nothing is fetched: update them with
`uv lock --upgrade-package genai-prices`. They are an estimate, not the bill.
"""

from decimal import Decimal
from importlib.metadata import version

from genai_prices import Usage, calc_price

from jobradar.ports.llm import LLMProvider, LLMUsage

_PRICES_VERSION = version("genai-prices")

# The one to upgrade to. By hand: the dearest of the list is an old one, or one
# made for something else. Ollama has none: its models are not sold.
LARGEST: dict[LLMProvider, str] = {
    "anthropic": "claude-fable-5-2",
    "openai": "gpt-6.3-astra",
}


def priced(
    provider: LLMProvider, model: str, tokens_in: int, tokens_out: int
) -> LLMUsage:
    """An attempt with its cost, which is None if the model has no known price."""
    if provider == "ollama":
        return LLMUsage(model, tokens_in, tokens_out, Decimal(0), None)
    try:
        price = calc_price(
            Usage(input_tokens=tokens_in, output_tokens=tokens_out),
            model_ref=model,
            provider_id=provider,
        )
    except LookupError:
        return LLMUsage(model, tokens_in, tokens_out, None, None)
    return LLMUsage(model, tokens_in, tokens_out, price.total_price, _PRICES_VERSION)


def is_largest(provider: LLMProvider, model: str) -> bool:
    """Whether there is no larger one to upgrade to: it costs as much, or more.

    One with no known price is taken for a smaller one.
    """
    largest = LARGEST.get(provider)
    if largest is None or model == largest:
        return True
    cost = priced(provider, model, 1000, 1000).cost_usd
    top = priced(provider, largest, 1000, 1000).cost_usd
    return cost is not None and top is not None and cost >= top
