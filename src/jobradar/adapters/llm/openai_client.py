"""OpenAI's models, through OpenAI's SDK."""

import openai
from pydantic import BaseModel, ValidationError

from jobradar.adapters.llm.prices import priced
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage


class OpenAIClient:
    """The LLMClient for OpenAI."""

    def __init__(
        self,
        api_key: str | None,
        model: str,
        *,
        http_client: openai.DefaultHttpxClient | None = None,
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
        # Without a key there is no SDK client: it would refuse to be built, or
        # take one from the environment that was not meant for this app.
        self._client = (
            openai.OpenAI(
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
            raise LLMError("set OPENAI_API_KEY in .env and restart")
        # The SDK's strict form of the schema, which it offers for tools.
        strict = openai.pydantic_function_tool(schema)["function"]["parameters"]
        # create() and not parse(), which validates the text before the reason
        # it stopped can be read.
        try:
            response = self._client.responses.create(
                model=self._model,
                max_output_tokens=max_tokens,
                instructions=system,
                input=user,
                text={
                    "format": {
                        "type": "json_schema",
                        "name": schema.__name__,
                        "schema": strict,
                        "strict": True,
                    }
                },
                store=False,
            )
        except openai.AuthenticationError as error:
            raise LLMError(
                "OpenAI refused OPENAI_API_KEY", code="refused_key"
            ) from error
        except openai.NotFoundError as error:
            raise LLMError(f"OpenAI has no model {self._model}") from error
        except openai.APIStatusError as error:
            raise LLMError(f"OpenAI answered: {error.message}") from error
        except openai.APIConnectionError as error:
            raise LLMError("could not reach OpenAI") from error

        usage: tuple[LLMUsage, ...] = ()
        if response.usage is not None:
            usage = (
                priced(
                    "openai",
                    response.model,
                    response.usage.input_tokens,
                    response.usage.output_tokens,
                ),
            )
        if response.error is not None:
            raise LLMError(f"OpenAI answered: {response.error.message}", usage)
        if response.status == "incomplete":
            details = response.incomplete_details
            if details is not None and details.reason == "content_filter":
                raise LLMError("the model declined to answer", usage)
            raise LLMError(f"the answer was cut short at {max_tokens} tokens", usage)
        text = ""
        for item in response.output:
            if item.type != "message":
                continue
            for part in item.content:
                if part.type == "refusal":
                    raise LLMError("the model declined to answer", usage)
                text += part.text
        try:
            value = schema.model_validate_json(text)
        except ValidationError as error:
            raise LLMError(
                f"the answer did not fit {schema.__name__}", usage
            ) from error
        return LLMResult(value, response.model, usage)
