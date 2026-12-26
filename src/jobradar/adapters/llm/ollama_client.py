"""Models that run on the user's own computer, through Ollama."""

from typing import Any

import httpx2
from pydantic import BaseModel, ValidationError

from jobradar.adapters.llm.prices import priced
from jobradar.ports.llm import LLMError, LLMResult

# The prompt and the answer share it. Asked for on every call, because Ollama's
# own default is too short for a resume. The same for all of them: Ollama loads
# the model again when it changes.
_CONTEXT_TOKENS = 32768
# How long the model stays in the graphics card after a call: long enough not to
# load it again for the next one, and then the card is the user's again.
_KEEP_LOADED = "1m"
_MINUTES = 10


class OllamaClient:
    """The LLMClient for Ollama."""

    def __init__(
        self,
        url: str,
        model: str,
        *,
        transport: httpx2.BaseTransport | None = None,
    ) -> None:
        """
        Args:
            url: Where Ollama listens, with no slash at the end.
            model: The model as Ollama names it, such as 'qwen3.5:9b'.
            transport: In place of the network, for tests.
        """
        self._url = url
        self._model = model
        self._transport = transport

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        answer = self._post(
            {
                "model": self._model,
                "messages": [
                    {"role": "system", "content": system},
                    {"role": "user", "content": user},
                ],
                "format": schema.model_json_schema(),
                "stream": False,
                # Thinking took ten times as long, and most answers were cut
                # short before they began.
                "think": False,
                "keep_alive": _KEEP_LOADED,
                "options": {
                    "temperature": 0,
                    "num_ctx": _CONTEXT_TOKENS,
                    "num_predict": max_tokens,
                },
            }
        )
        written = answer["eval_count"]
        usage = (
            priced("ollama", answer["model"], answer["prompt_eval_count"], written),
        )
        if answer["done_reason"] == "length":
            # Not max_tokens: a long prompt can fill the context before.
            raise LLMError(f"the answer was cut short at {written} tokens", usage)
        try:
            value = schema.model_validate_json(answer["message"]["content"])
        except ValidationError as error:
            raise LLMError(
                f"the answer did not fit {schema.__name__}", usage
            ) from error
        return LLMResult(value, answer["model"], usage)

    def _post(self, body: dict[str, Any]) -> dict[str, Any]:
        try:
            # trust_env: a proxy set for the internet must not get what is meant
            # to stay on this computer.
            with httpx2.Client(
                transport=self._transport,
                timeout=httpx2.Timeout(_MINUTES * 60, connect=5),
                trust_env=False,
            ) as client:
                response = client.post(f"{self._url}/api/chat", json=body)
        except httpx2.ReadTimeout as error:
            raise LLMError(
                f"Ollama took more than {_MINUTES} minutes to answer"
            ) from error
        except httpx2.HTTPError as error:
            raise LLMError(
                f"could not reach Ollama at {self._url}; open it and try again"
            ) from error
        if response.status_code == 404:
            raise LLMError(
                f"Ollama has no model {self._model}; run: ollama pull {self._model}"
            )
        try:
            answer = response.json()
        except ValueError:
            answer = None
        if not isinstance(answer, dict):
            answer = {}
        if response.is_success and "message" in answer:
            return answer
        reason = answer.get("error", f"HTTP {response.status_code}")
        raise LLMError(f"Ollama answered: {reason}")
