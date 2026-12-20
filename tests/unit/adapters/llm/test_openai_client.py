import json
from typing import Any

import httpx2
import pytest
from openai import DefaultHttpxClient
from pydantic import BaseModel

from jobradar.adapters.llm.openai_client import OpenAIClient
from jobradar.adapters.llm.prices import priced
from jobradar.ports.llm import LLMError, LLMResult


class City(BaseModel):
    name: str
    population: int


ANSWER = '{"name": "Quito", "population": 2000000}'


def response(part: dict[str, Any] | None = None, **fields: Any) -> dict[str, Any]:
    text = {"type": "output_text", "text": ANSWER, "annotations": []}
    return {
        "id": "resp_1",
        "object": "response",
        "created_at": 0,
        "model": "some-model-2026",
        "status": "completed",
        "output": [
            {"type": "reasoning", "id": "rs_1", "summary": []},
            {
                "type": "message",
                "id": "msg_1",
                "role": "assistant",
                "status": "completed",
                "content": [part or text],
            },
        ],
        "usage": {"input_tokens": 120, "output_tokens": 45, "total_tokens": 165},
        **fields,
    }


class Api:
    """The API, answering one thing and remembering what it was asked."""

    def __init__(self, body: dict[str, Any], status: int = 200) -> None:
        self.requests: list[httpx2.Request] = []
        self._body, self._status = body, status

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(request)
        return httpx2.Response(self._status, json=self._body)


def ask(api, key: str | None = "sk-test") -> LLMResult[City]:
    client = OpenAIClient(
        api_key=key,
        model="some-model",
        http_client=DefaultHttpxClient(transport=httpx2.MockTransport(api)),
        max_retries=0,
    )
    return client.complete_structured(system="Be exact.", user="Quito?", schema=City)


def test_the_answer_comes_back_as_the_schema_with_what_it_cost():
    result = ask(Api(response()))

    assert result == LLMResult(
        City(name="Quito", population=2000000),
        "some-model-2026",
        (priced("openai", "some-model-2026", 120, 45),),
    )


def test_the_request_asks_for_the_schema_and_for_nothing_to_be_kept():
    api = Api(response())

    ask(api)

    body = json.loads(api.requests[0].content)
    assert (body["model"], body["max_output_tokens"]) == ("some-model", 16000)
    assert (body["instructions"], body["input"]) == ("Be exact.", "Quito?")
    # A resume holds personal data: OpenAI keeps responses unless told not to.
    assert body["store"] is False
    format = body["text"]["format"]
    assert (format["type"], format["name"], format["strict"]) == (
        "json_schema",
        "City",
        True,
    )
    assert format["schema"]["required"] == ["name", "population"]
    assert format["schema"]["additionalProperties"] is False


def test_a_refusal_is_an_error():
    refusal = {"type": "refusal", "refusal": "I cannot"}

    with pytest.raises(LLMError, match="declined") as raised:
        ask(Api(response(refusal)))

    assert raised.value.usage == (priced("openai", "some-model-2026", 120, 45),)


@pytest.mark.parametrize(
    ("reason", "says"),
    [("max_output_tokens", "cut short"), ("content_filter", "declined")],
)
def test_an_answer_that_did_not_finish_is_an_error(reason: str, says: str):
    half = {"type": "output_text", "text": '{"name": "Qu', "annotations": []}
    body = response(half, status="incomplete", incomplete_details={"reason": reason})

    with pytest.raises(LLMError, match=says) as raised:
        ask(Api(body))

    assert raised.value.usage == (priced("openai", "some-model-2026", 120, 45),)


def test_a_response_that_failed_is_an_error_that_says_why():
    body = response(
        status="failed",
        output=[],
        error={"code": "server_error", "message": "it broke"},
    )

    with pytest.raises(LLMError, match="it broke"):
        ask(Api(body))


def test_an_answer_that_does_not_fit_the_schema_is_an_error():
    wrong = {"type": "output_text", "text": '{"name": "Q"}', "annotations": []}

    with pytest.raises(LLMError, match="did not fit"):
        ask(Api(response(wrong)))


@pytest.mark.parametrize(
    ("status", "says"),
    [
        (401, "OPENAI_API_KEY"),
        (404, "some-model"),
        # OpenAI answers 429 both to too many requests and to no credit.
        (429, "exceeded your current quota"),
        (400, "exceeded your current quota"),
    ],
)
def test_what_the_api_refuses_is_an_error_that_says_why(status: int, says: str):
    refused = {"error": {"message": "You exceeded your current quota", "type": "x"}}

    with pytest.raises(LLMError, match=says):
        ask(Api(refused, status))


def test_a_refused_key_says_so_in_a_code_of_its_own():
    refused = {
        "error": {
            "message": "Incorrect API key provided",
            "type": "invalid_request_error",
        }
    }

    with pytest.raises(LLMError, match="OPENAI_API_KEY") as raised:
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

    with pytest.raises(LLMError, match="reach"):
        ask(down)


def test_without_a_key_nothing_is_sent():
    api = Api(response())

    with pytest.raises(LLMError, match="OPENAI_API_KEY"):
        ask(api, key=None)

    assert api.requests == []
