"""Claude, through Anthropic's SDK."""

import anthropic
from anthropic.types.beta import BetaMessage
from pydantic import BaseModel, ValidationError

from jobradar.adapters.llm.prices import priced
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage

# Lets the API retry on another model what this one declines. A model without
# fallbacks runs alone, so no list of models is kept here.
_FALLBACK_BETA = "server-side-fallback-2026-07-01"


class AnthropicClient:
    """The LLMClient for Claude."""

    def __init__(
        self,
        api_key: str | None,
        model: str,
        *,
        http_client: anthropic.DefaultHttpxClient | None = None,
        max_retries: int = 2,
    ) -> None:
        """
        Args:
            api_key: None if the user has not set one: each call then fails.
            model: The model's id, without the provider.
            http_client: In place of the SDK's own, for tests.
            max_retries: How often the SDK retries what a retry can fix.
        """
        self._model = model
        # Without a key there is no SDK client: it would go looking for other
        # credentials, and the only ones meant for this app are in .env.
        self._client = (
            anthropic.Anthropic(
                api_key=api_key, http_client=http_client, max_retries=max_retries
            )
            if api_key
            else None
        )

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        if self._client is None:
            raise LLMError("set ANTHROPIC_API_KEY in .env and restart")
        # create() and not parse(), which validates the text before the reason
        # it stopped can be read: a refusal would surface as invalid JSON.
        try:
            message = self._client.beta.messages.create(
                model=self._model,
                max_tokens=max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_config={
                    "format": {
                        "type": "json_schema",
                        "schema": anthropic.transform_schema(schema),
                    }
                },
                betas=[_FALLBACK_BETA],
                fallbacks="default",
            )
        except anthropic.AuthenticationError as error:
            raise LLMError(
                "Anthropic refused ANTHROPIC_API_KEY", code="refused_key"
            ) from error
        except anthropic.NotFoundError as error:
            raise LLMError(f"Anthropic has no model {self._model}") from error
        except anthropic.RateLimitError as error:
            raise LLMError("Anthropic's rate limit was hit; try later") from error
        except anthropic.APIStatusError as error:
            raise LLMError(f"Anthropic answered: {error.message}") from error
        except anthropic.APIConnectionError as error:
            raise LLMError("could not reach Anthropic") from error

        usage = _usage(message)
        if message.stop_reason == "refusal":
            raise LLMError("the model declined to answer", usage)
        if message.stop_reason == "max_tokens":
            raise LLMError(f"the answer was cut short at {max_tokens} tokens", usage)
        # After a fallback, what came before it is the declined model's.
        text = ""
        for block in message.content:
            if block.type == "fallback":
                text = ""
            elif block.type == "text":
                text += block.text
        try:
            value = schema.model_validate_json(text)
        except ValidationError as error:
            raise LLMError(
                f"the answer did not fit {schema.__name__}", usage
            ) from error
        return LLMResult(value, message.model, usage)


def _usage(message: BetaMessage) -> tuple[LLMUsage, ...]:
    # With a fallback, message.usage counts only the model that answered:
    # iterations has every attempt. No prompt caching is used, so there are no
    # cache tokens to add.
    attempts = tuple(
        priced(
            "anthropic",
            entry.model or message.model,
            entry.input_tokens,
            entry.output_tokens,
        )
        for entry in message.usage.iterations or []
        if entry.type == "message" or entry.type == "fallback_message"
    )
    if attempts:
        return attempts
    return (
        priced(
            "anthropic",
            message.model,
            message.usage.input_tokens,
            message.usage.output_tokens,
        ),
    )
