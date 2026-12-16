"""What a call to a model costs, with the list prices of genai-prices.

The prices come inside the package and nothing is fetched: update them with
`uv lock --upgrade-package genai-prices`. They are an estimate, not the bill.
"""

from importlib.metadata import version

from genai_prices import Usage, calc_price

from jobradar.ports.llm import LLMProvider, LLMUsage

_PRICES_VERSION = version("genai-prices")


def priced(
    provider: LLMProvider, model: str, tokens_in: int, tokens_out: int
) -> LLMUsage:
    """An attempt with its cost, which is None if the model has no known price."""
    try:
        price = calc_price(
            Usage(input_tokens=tokens_in, output_tokens=tokens_out),
            model_ref=model,
            provider_id=provider,
        )
    except LookupError:
        return LLMUsage(model, tokens_in, tokens_out, None, None)
    return LLMUsage(model, tokens_in, tokens_out, price.total_price, _PRICES_VERSION)
