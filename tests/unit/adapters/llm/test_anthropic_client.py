import json
from typing import Any

import httpx2
import pytest
from anthropic import DefaultHttpxClient
from pydantic import BaseModel

from jobradar.adapters.llm.anthropic_client import AnthropicClient
from jobradar.adapters.llm.prices import priced
from jobradar.ports.llm import LLMError, LLMResult


class City(BaseModel):
    name: str
    population: int


ANSWER = '{"name": "Quito", "population": 2000000}'


def message(*content: dict[str, Any], stop_reason: str = "end_turn") -> dict[str, Any]:
    return {
        "id": "msg_1",
        "type": "message",
        "role": "assistant",
        "model": "claude-opus-5-5",
        "content": list(content)
        or [
            {"type": "thinking", "thinking": "", "signature": "x"},
            {"type": "text", "text": ANSWER},
        ],
        "stop_reason": stop_reason,
        "stop_sequence": None,
        "usage": {"input_tokens": 120, "output_tokens": 45},
    }


class Api:
    """The API, answering one thing and remembering what it was asked."""

    def __init__(self, body: dict[str, Any], status: int = 200) -> None:
        self.requests: list[httpx2.Request] = []
        self._body, self._status = body, status

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return httpx2.Response(self._status, json=self._body)


def ask(
    api, model: str = "claude-opus-5-5", key: str | None = "sk-test"
) -> LLMResult[City]:
    client = AnthropicClient(
        api_key=key,
        model=model,
        http_client=DefaultHttpxClient(transport=httpx2.MockTransport(api)),
        max_retries=0,
    )
    return client.complete_structured(system="Be exact.", user="Quito?", schema=City)


def test_the_answer_comes_back_as_the_schema_with_what_it_cost():
    result = ask(Api(message()))

    assert result == LLMResult(
        City(name="Quito", population=2000000),
        "claude-opus-5-5",
        (priced("anthropic", "claude-opus-5-5", 120, 45),),
    )


def test_the_request_asks_for_the_schema():
    api = Api(message())

    ask(api)

    body = json.loads(api.requests[0].content)
    assert (body["model"], body["max_tokens"]) == ("claude-opus-5-5", 16000)
    assert body["system"] == "Be exact."
    assert body["messages"] == [{"role": "user", "content": "Quito?"}]
    schema = body["output_config"]["format"]["schema"]
    assert schema["required"] == ["name", "population"]
    assert schema["additionalProperties"] is False


def test_a_refusal_is_retried_on_another_model_by_the_api():
    api = Api(message())

    ask(api)

    assert json.loads(api.requests[0].content)["fallbacks"] == "default"
    assert "server-side-fallback" in api.requests[0].headers["anthropic-beta"]


def test_after_a_fallback_only_what_the_second_model_wrote_counts():
    hop = {
        "type": "fallback",
        "from": {"model": "claude-opus-5-5"},
        "to": {"model": "claude-opus-4-8"},
    }
    api = Api(
        message(
            {"type": "text", "text": '{"name": "Qu'},
            hop,
            {"type": "text", "text": ANSWER},
        )
    )

    assert ask(api).value.name == "Quito"


def test_each_attempt_of_a_fallback_is_billed_by_itself():
    body = message()
    body["model"] = "claude-opus-4-8"
    body["usage"]["iterations"] = [
        {
            "type": "message",
            "model": "claude-opus-5-5",
            "input_tokens": 100,
            "output_tokens": 7,
            "cache_read_input_tokens": 0,
            "cache_creation_input_tokens": 0,
        },
        {
            "type": "fallback_message",
            "model": "claude-opus-4-8",
            "input_tokens": 120,
            "output_tokens": 45,
            "cache_read_input_tokens": 0,
            "cache_creation_input_tokens": 0,
        },
    ]

    assert ask(Api(body)).usage == (
        priced("anthropic", "claude-opus-5-5", 100, 7),
        priced("anthropic", "claude-opus-4-8", 120, 45),
    )


@pytest.mark.parametrize(
    ("stop_reason", "says"), [("refusal", "declined"), ("max_tokens", "cut short")]
)
def test_an_answer_that_did_not_finish_is_an_error(stop_reason: str, says: str):
    half = {"type": "text", "text": '{"name": "Qu'}

    with pytest.raises(LLMError, match=says) as raised:
        ask(Api(message(half, stop_reason=stop_reason)))

    assert raised.value.usage == (priced("anthropic", "claude-opus-5-5", 120, 45),)


def test_an_answer_that_does_not_fit_the_schema_is_an_error():
    wrong = {"type": "text", "text": '{"name": "Quito"}'}

    with pytest.raises(LLMError, match="did not fit") as raised:
        ask(Api(message(wrong)))

    assert raised.value.usage == (priced("anthropic", "claude-opus-5-5", 120, 45),)


@pytest.mark.parametrize(
    ("status", "says"),
    [
        (401, "ANTHROPIC_API_KEY"),
        (404, "no-such-model"),
        (429, "rate limit"),
        (400, "credit balance is too low"),
        (529, "credit balance is too low"),
    ],
)
def test_what_the_api_refuses_is_an_error_that_says_why(status: int, says: str):
    refused = {
        "type": "error",
        "error": {"type": "x", "message": "Your credit balance is too low"},
    }

    with pytest.raises(LLMError, match=f"(?i){says}"):
        ask(Api(refused, status), model="no-such-model")


def test_a_refused_key_says_so_in_a_code_of_its_own():
    refused = {
        "type": "error",
        "error": {"type": "authentication_error", "message": "invalid x-api-key"},
    }

    with pytest.raises(LLMError, match="ANTHROPIC_API_KEY") as raised:
        ask(Api(refused, 401))

    # The screen tells it apart: it says how to fix it, and that nothing was paid.
    assert raised.value.code == "refused_key"


def test_other_errors_have_no_code():
    wrong = {"error": {"message": "Your credit balance is too low", "type": "x"}}

    with pytest.raises(LLMError) as raised:
        ask(Api(wrong, 400))

    assert raised.value.code is None


def test_an_api_that_does_not_answer_is_an_error():
    def down(request: httpx2.Request) -> httpx2.Response:
        raise httpx2.ConnectError("refused", request=request)

    with pytest.raises(LLMError, match="reach") as raised:
        ask(down)

    # Nothing answered, so there are no tokens to count.
    assert raised.value.usage == ()


def test_without_a_key_nothing_is_sent():
    api = Api(message())

    with pytest.raises(LLMError, match="ANTHROPIC_API_KEY"):
        ask(api, key=None)

    assert api.requests == []
