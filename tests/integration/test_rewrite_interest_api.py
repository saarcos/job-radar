"""Writing again only why the user wants the job, against a real Postgres and a
fake model."""

from concurrent.futures import ThreadPoolExecutor
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.orm import Session

from jobradar.domain.interest import Interest
from jobradar.ports.llm import LLMError
from tests.fakes import BlockedLLMClient, FakeLLMClient
from tests.integration.test_generate_resume_api import (
    add_facts,
    add_posting,
    answer,
    apply,
    calls,
    content_of,
    edit,
    generate,
    use,
)

NEW = Interest(text="Your clients wait on APIs. I designed one.")


@pytest.fixture
def version(client: TestClient, session: Session) -> dict[str, Any]:
    """A resume with its reason, as the API gives it whole."""
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    generated = generate(client, add_posting(session)).json()["id"]
    return client.get(f"/api/resume-versions/{generated}").json()


def rewrite(client: TestClient, version: int, **body: Any):
    return client.post(f"/api/resume-versions/{version}/interest", json=body)


def test_only_the_reason_is_written_again(
    client: TestClient, session: Session, version: dict[str, Any]
):
    use(FakeLLMClient(NEW))

    response = rewrite(client, version["id"])

    assert response.status_code == 200, response.text
    # Nothing else changes: not even that it was edited, which it was not.
    content = version["content"] | {"interest": NEW.text}
    assert response.json() == version | {"content": content}
    stored = client.get(f"/api/resume-versions/{version['id']}").json()
    assert stored == response.json()
    assert [(call.task, call.job_posting_id) for call in calls(session)] == [
        ("resume", version["job_posting_id"]),
        ("interest", version["job_posting_id"]),
    ]


def test_the_model_gets_the_reason_the_facts_the_posting_and_what_there_was(
    client: TestClient, version: dict[str, Any]
):
    model = use(FakeLLMClient(NEW))

    rewrite(client, version["id"], reason=" I buy there. ")
    rewrite(client, version["id"])

    (system, user, schema), (_, without_reason, _) = model.calls
    assert schema is Interest
    for said in ["Diseñé la API.", "We need REST APIs.", "English", "Globex"]:
        assert said in user
    assert version["content"]["interest"] in user
    assert "The candidate's reason:\nI buy there." in user
    assert "The candidate's reason:" not in without_reason
    assert NEW.text in without_reason
    for private in ["Ada Example", "ada@example.com", "900 000 000", "ada-example"]:
        assert private not in system + user


def test_what_nobody_said_is_found_in_the_new_reason(
    client: TestClient, version: dict[str, Any]
):
    use(FakeLLMClient(Interest(text="I designed 40 APIs.")))

    body = rewrite(client, version["id"]).json()

    (issue,) = body["validation"]["issues"]
    assert (issue["severity"], issue["field"], issue["found"]) == (
        "blocking",
        "interest",
        "40",
    )


def test_a_reason_is_some_text(client: TestClient, version: dict[str, Any]):
    model = use(FakeLLMClient(NEW))

    assert rewrite(client, version["id"], reason=" ").status_code == 422
    assert model.calls == []


def test_the_reason_of_a_resume_that_was_sent_is_not_written_again(
    client: TestClient, version: dict[str, Any]
):
    apply(client, version["job_posting_id"], version["id"])
    model = use(FakeLLMClient(NEW))

    response = rewrite(client, version["id"])

    assert response.status_code == 409
    assert "was sent with your application" in response.json()["detail"]
    assert model.calls == []


def test_a_posting_with_no_description_gives_nothing_to_write_from(
    client: TestClient, session: Session, version: dict[str, Any]
):
    session.execute(text("UPDATE job_postings SET description_md = NULL"))
    session.commit()
    model = use(FakeLLMClient(NEW))

    assert rewrite(client, version["id"]).status_code == 409
    assert model.calls == []


def test_a_resume_that_does_not_exist_has_no_reason(client: TestClient):
    use(FakeLLMClient(NEW))

    assert rewrite(client, 999).status_code == 404


def test_a_model_that_fails_leaves_the_reason_there_was(
    client: TestClient, version: dict[str, Any]
):
    use(FakeLLMClient(error=LLMError("the model is overloaded")))

    assert rewrite(client, version["id"]).status_code == 502

    assert content_of(client, version["id"]) == version["content"]


def test_what_happens_while_the_model_writes(
    client: TestClient, version: dict[str, Any]
):
    model = BlockedLLMClient(NEW)
    use(model)
    edited = version["content"] | {"headline": "API Developer"}

    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(rewrite, client, version["id"])
        try:
            assert model.asked.wait(timeout=10)
            second = rewrite(client, version["id"])
            regenerated = generate(client, version["job_posting_id"], regenerate=True)
            saved = edit(client, version["id"], edited | {"interest": None})
        finally:
            model.may_answer.set()
        rewritten = first.result()

    # Neither is paid for: both would write for the same posting at once.
    assert (second.status_code, regenerated.status_code) == (409, 409)
    assert len(model.calls) == 1
    # What was saved meanwhile stays.
    assert saved.status_code == 200
    assert rewritten.json()["content"] == edited | {"interest": NEW.text}
    assert rewritten.json()["edited_at"] == saved.json()["edited_at"]


def test_what_the_user_wrote_while_the_model_did_is_not_replaced(
    client: TestClient, version: dict[str, Any]
):
    model = BlockedLLMClient(NEW)
    use(model)
    mine = version["content"] | {"interest": "Mine."}

    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(rewrite, client, version["id"])
        try:
            assert model.asked.wait(timeout=10)
            # From another tab, or after reloading: this one does not let it.
            edit(client, version["id"], mine)
        finally:
            model.may_answer.set()
        refused = first.result()

    assert refused.status_code == 409
    assert "yours was kept" in refused.json()["detail"]
    assert content_of(client, version["id"]) == mine


def test_an_edit_that_does_not_touch_the_reason_keeps_the_new_one(
    client: TestClient, version: dict[str, Any]
):
    use(FakeLLMClient(NEW))
    rewrite(client, version["id"])

    # What the page has is older: it was read before.
    stale = version["content"] | {"headline": "API Developer", "interest": None}
    saved = edit(client, version["id"], stale).json()

    assert saved["content"] == stale | {"interest": NEW.text}


def test_a_resume_sent_while_the_model_writes_stays_as_it_was_sent(
    client: TestClient, version: dict[str, Any]
):
    model = BlockedLLMClient(NEW)
    use(model)

    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(rewrite, client, version["id"])
        try:
            assert model.asked.wait(timeout=10)
            apply(client, version["job_posting_id"], version["id"])
        finally:
            model.may_answer.set()
        assert first.result().status_code == 409

    assert content_of(client, version["id"]) == version["content"]
