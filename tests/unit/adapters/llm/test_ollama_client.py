import json
from decimal import Decimal
from typing import Any

import httpx2
import pytest
from pydantic import BaseModel

from jobradar.adapters.llm.ollama_client import OllamaClient
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage


class City(BaseModel):
    name: str
    population: int


ANSWER = '{"name": "Quito", "population": 2000000}'
USAGE = LLMUsage("some-model:9b", 120, 45, Decimal(0), None)


def response(text: str = ANSWER, **fields: Any) -> dict[str, Any]:
    return {
        "model": "some-model:9b",
        "message": {"role": "assistant", "content": text},
        "done": True,
        "done_reason": "stop",
        "prompt_eval_count": 120,
        "eval_count": 45,
        **fields,
    }


class Api:
    """Ollama, answering one thing and remembering what it was asked."""

    def __init__(self, body: dict[str, Any] | str, status: int = 200) -> None:
        self.requests: list[httpx2.Request] = []
        self._body, self._status = body, status

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        if isinstance(self._body, str):
            return httpx2.Response(self._status, text=self._body)
        return httpx2.Response(self._status, json=self._body)


def ask(api, **options: int) -> LLMResult[City]:
    client = OllamaClient(
        "http://ollama.test:11434",
        "some-model:9b",
        transport=httpx2.MockTransport(api),
    )
    return client.complete_structured(
        system="Be exact.", user="Quito?", schema=City, **options
    )


def test_the_answer_comes_back_as_the_schema_and_costs_nothing():
    result = ask(Api(response()))

    assert result == LLMResult(
        City(name="Quito", population=2000000), "some-model:9b", (USAGE,)
    )


def test_the_request_asks_for_the_schema_with_room_to_answer():
    api = Api(response())

    ask(api)

    assert str(api.requests[0].url) == "http://ollama.test:11434/api/chat"
    body = json.loads(api.requests[0].content)
    assert body["model"] == "some-model:9b"
    assert body["messages"] == [
        {"role": "system", "content": "Be exact."},
        {"role": "user", "content": "Quito?"},
    ]
    assert body["format"] == City.model_json_schema()
    # Streamed, the first line would be read as the whole answer.
    assert body["stream"] is False
    assert body["think"] is False
    assert body["options"] == {
        "temperature": 0,
        "num_ctx": 32768,
        "num_predict": 16000,
    }


def test_the_model_leaves_the_graphics_card_after_a_minute():
    api = Api(response())

    ask(api)

    assert json.loads(api.requests[0].content)["keep_alive"] == "1m"


@pytest.mark.parametrize(
    ("written", "says"),
    [
        (16000, "cut short at 16000 tokens"),
        # A long prompt fills the context before the answer gets that far.
        (900, "cut short at 900 tokens"),
    ],
)
def test_an_answer_that_did_not_finish_is_an_error(written: int, says: str):
    half = response('{"name": "Qu', done_reason="length", eval_count=written)

    with pytest.raises(LLMError, match=says) as raised:
        ask(Api(half))

    assert raised.value.usage == (
        LLMUsage("some-model:9b", 120, written, Decimal(0), None),
    )


def test_an_answer_that_does_not_fit_the_schema_is_an_error():
    with pytest.raises(LLMError, match="did not fit City") as raised:
        ask(Api(response('{"name": "Quito"}')))

    assert raised.value.usage == (USAGE,)


def test_a_model_that_is_not_downloaded_says_how_to_get_it():
    missing = {"error": "model 'some-model:9b' not found"}

    with pytest.raises(LLMError, match="run: ollama pull some-model:9b"):
        ask(Api(missing, 404))


def test_what_ollama_refuses_is_an_error_that_says_why():
    refused = {"error": "the prompt is longer than the context length"}

    with pytest.raises(
        LLMError, match="Ollama answered: the prompt is longer than the context"
    ) as raised:
        ask(Api(refused, 400))

    assert raised.value.usage == ()


@pytest.mark.parametrize(("body", "status"), [("<html>", 200), ("[]", 502)])
def test_an_answer_that_is_not_ollamas_is_an_error(body: str, status: int):
    # Something else may be listening on that port.
    with pytest.raises(LLMError, match=f"Ollama answered: HTTP {status}"):
        ask(Api(body, status))


def test_an_ollama_that_is_closed_says_what_to_do():
    def down(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("refused", request=request)

    with pytest.raises(LLMError) as raised:
        ask(down)

    assert str(raised.value) == (
        "could not reach Ollama at http://ollama.test:11434; open it and try again"
    )


def test_an_answer_that_takes_too_long_is_an_error():
    def slow(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ReadTimeout("slow", request=request)

    with pytest.raises(LLMError, match="took more than 10 minutes"):
        ask(slow)
