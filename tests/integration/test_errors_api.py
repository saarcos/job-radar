"""What a request that fails answers, and what it leaves in the log."""

from collections.abc import Iterator
from contextlib import contextmanager

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import URL, create_engine, text
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.db import CONNECT_TIMEOUT_SECONDS, get_session
from jobradar.adapters.persistence.models import JobPostingRow
from jobradar.api.dependencies import job_sources, resume_model
from jobradar.api.main import app
from jobradar.ports.llm import LLMError
from tests.fakes import FakeLLMClient

APPLIED = {"status": "applied", "resume_version_id": None, "notes": None}
PROFILE = {
    "full_name": "Ada Example",
    "headline": "Developer",
    "location": "Lima",
    "email": "ada@example.com",
    "phone": None,
    "links": [],
    "facts_language": "en",
    "summary": None,
}
PROJECT = {
    "name": "Radar",
    "kind": None,
    "repo_url": None,
    "live_url": None,
    "stack": [],
    "bullets": [],
}


def add_posting(session: Session) -> int:
    posting = JobPostingRow(
        canonical_key="acme|backend",
        company="Acme",
        title="Backend Engineer",
        url="https://jobs.example/1",
        description_md="Python.",
    )
    session.add(posting)
    session.commit()
    return posting.id


# What the API refuses


def test_what_does_not_exist_is_logged_with_its_reason(client, caplog):
    response = client.put("/api/applications/999", json=APPLIED)

    assert response.status_code == 404
    reason = response.json()["detail"]
    assert caplog.messages == [f"PUT /api/applications/999: {reason}"]


def test_a_conflict_is_logged_with_its_reason(client, session, caplog):
    posting = add_posting(session)
    client.post(f"/api/jobs/{posting}/application", json=APPLIED)

    response = client.post(f"/api/jobs/{posting}/application", json=APPLIED)

    assert response.status_code == 409
    reason = response.json()["detail"]
    assert caplog.messages == [f"POST /api/jobs/{posting}/application: {reason}"]


def test_a_malformed_body_is_logged_without_what_was_sent(client, caplog):
    body = PROFILE | {"full_name": "", "phone": ["+51 900 000 000"]}

    response = client.put("/api/profile", json=body)

    assert response.status_code == 422
    # As FastAPI answers it: the screen puts each problem next to its field.
    assert [problem["loc"] for problem in response.json()["detail"]] == [
        ["body", "full_name"],
        ["body", "phone"],
    ]
    assert caplog.messages == [
        "PUT /api/profile: body.full_name: String should have at least 1 character;"
        " body.phone: Input should be a valid string"
    ]


# The model


def test_a_model_that_fails_is_logged_with_the_original_cause(client, session, caplog):
    posting = add_posting(session)
    client.put("/api/profile", json=PROFILE)
    client.post("/api/projects", json=PROJECT)
    failure = LLMError("could not reach the model")
    failure.__cause__ = TimeoutError("no answer in 60 s")
    app.dependency_overrides[resume_model] = lambda: FakeLLMClient(error=failure)

    response = client.post(f"/api/jobs/{posting}/resume", json={"language": "en"})

    assert response.status_code == 502
    assert response.json() == {"detail": "could not reach the model"}
    assert caplog.messages == [
        f"POST /api/jobs/{posting}/resume: could not reach the model"
    ]
    assert "TimeoutError: no answer in 60 s" in caplog.text


# The database


@contextmanager
def api_on(url: URL, **connect_args: object) -> Iterator[None]:
    """Point the API at another database; the client fixture undoes it."""
    engine = create_engine(
        url, connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS} | connect_args
    )

    def get_other_session() -> Iterator[Session]:
        with Session(engine) as session:
            yield session

    app.dependency_overrides[get_session] = get_other_session
    yield
    engine.dispose()


def test_without_a_database_the_answer_is_a_503_that_says_so(
    client, sync_engine, caplog
):
    # It fails at once. A port where nobody listens raises the same error, but
    # on Windows only after the whole connect timeout.
    with api_on(sync_engine.url.set(database="jobradar_missing_test")):
        response = client.get("/api/jobs")

    assert response.status_code == 503
    assert response.json() == {
        "detail": "the database is not available; the reason is in the API's log"
    }
    (logged,) = caplog.messages
    assert logged.startswith("GET /api/jobs: ")
    assert 'database "jobradar_missing_test" does not exist' in logged


def test_a_query_that_fails_is_logged_without_the_data_it_had(
    client, session, sync_engine, caplog
):
    # Another session holds the table, so the API's INSERT gives up waiting.
    session.execute(text("LOCK TABLE profile IN SHARE MODE"))

    with api_on(sync_engine.url, options="-c lock_timeout=100"):
        response = client.put("/api/profile", json=PROFILE)

    assert response.status_code == 503
    assert "PUT /api/profile: canceling statement due to lock timeout" in caplog.text
    assert "Ada Example" not in caplog.text


# A bug


@pytest.fixture
def bug(client: TestClient) -> None:
    def broken() -> None:
        raise KeyError("a bug")

    app.dependency_overrides[job_sources] = broken


@pytest.mark.usefixtures("bug")
def test_a_bug_answers_where_to_look():
    # The default client raises the error instead of giving the answer.
    client = TestClient(app, raise_server_exceptions=False)

    response = client.post("/api/sync")

    assert response.status_code == 500
    assert response.json() == {
        "detail": "something broke in the API; the detail is in its log"
    }


@pytest.mark.usefixtures("bug")
def test_a_bug_still_reaches_the_server_which_logs_its_traceback(client):
    with pytest.raises(KeyError, match="a bug"):
        client.post("/api/sync")
