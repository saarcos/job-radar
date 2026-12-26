"""Adapting the resume to a posting and reading what was adapted, against a real
Postgres and a fake model."""

import copy
import json
import re
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pydantic import BaseModel
from pypdf import PdfReader
from sqlalchemy import Engine, select, text
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import LLMCallRow, ResumeVersionRow
from jobradar.api.dependencies import resume_model
from jobradar.api.main import app
from jobradar.application.resume_prompt import PROMPT_VERSION
from jobradar.domain.adaptation import AdaptedEntry, AdaptedResume
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage
from tests.fakes import BlockedLLMClient, FakeLLMClient
from tests.integration.database import meet

PROFILE = {
    "full_name": "Ada Example",
    "headline": "Desarrolladora",
    "location": "Lima, Perú",
    "email": "ada@example.com",
    "phone": "+51 900 000 000",
    "links": [{"label": "GitHub", "url": "https://github.com/ada-example"}],
    "facts_language": "es",
    "summary": None,
}
JOB = {
    "role": "Desarrolladora",
    "company": "Acme",
    "location": None,
    "start_date": "2023-01",
    "end_date": None,
    "stack": ["Go"],
    "bullets": ["Diseñé la API."],
}


def answer(client: TestClient, bullet: str = "Designed the API.") -> AdaptedResume:
    (job,) = client.get("/api/facts").json()["experiences"]
    source_id = f"exp:{job['bullets'][0]['id']}"
    return AdaptedResume.model_validate(
        {
            "headline": "Backend Developer",
            "summary": "",
            "experiences": [
                {
                    "id": job["id"],
                    "bullets": [{"source_id": source_id, "text": bullet}],
                }
            ],
            "projects": [],
            "skills_highlighted": [],
            "translations": [],
            "interest": "You need REST APIs, and I designed one.",
        }
    )


def use(model: FakeLLMClient) -> FakeLLMClient:
    app.dependency_overrides[resume_model] = lambda: model
    return model


def add_posting(
    session: Session,
    language: str | None = "en",
    description: str | None = "We need REST APIs.",
    key: str = "globex|backend",
) -> int:
    posting = session.execute(
        text(
            "INSERT INTO job_postings"
            " (canonical_key, company, title, url, language, description_md)"
            " VALUES (:key, 'Globex', 'Backend', 'https://example.com/1',"
            " :language, :description) RETURNING id"
        ),
        {"key": key, "language": language, "description": description},
    ).scalar_one()
    session.commit()
    return posting


def add_facts(client: TestClient) -> None:
    assert client.put("/api/profile", json=PROFILE).status_code == 200
    assert client.post("/api/experiences", json=JOB).status_code == 201


def generate(client: TestClient, posting: int, **body: Any):
    return client.post(f"/api/jobs/{posting}/resume", json=body)


def pdf_text(client: TestClient, version: int) -> str:
    response = client.get(f"/api/resume-versions/{version}.pdf")
    assert response.status_code == 200, response.text
    pages = PdfReader(BytesIO(response.content)).pages
    return "\n".join(page.extract_text() for page in pages)


def answer_shape() -> dict[str, Any]:
    return {
        "headline": "Backend Developer",
        "summary": "",
        "experiences": [],
        "projects": [],
        "skills_highlighted": [],
        "translations": [],
        "interest": "",
    }


def calls(session: Session) -> list[LLMCallRow]:
    return list(session.scalars(select(LLMCallRow).order_by(LLMCallRow.id)))


def test_a_resume_is_generated_and_downloaded(client: TestClient, session: Session):
    add_facts(client)
    posting = add_posting(session)
    use(FakeLLMClient(answer(client)))

    response = generate(client, posting)

    assert response.status_code == 200, response.text
    body = response.json()
    assert (body["job_posting_id"], body["language"], body["generated"]) == (
        posting,
        "en",
        True,
    )
    assert (body["model"], body["prompt_version"]) == ("fake", PROMPT_VERSION)
    printed = pdf_text(client, body["id"])
    assert "Designed the API." in printed
    assert "ada@example.com" in printed
    (call,) = calls(session)
    assert (call.task, call.job_posting_id) == ("resume", posting)


def test_the_model_gets_the_posting_and_the_facts_without_the_contact_data(
    client: TestClient, session: Session
):
    add_facts(client)
    model = use(FakeLLMClient(answer(client)))

    generate(client, add_posting(session))

    ((system, user, schema),) = model.calls
    assert schema is AdaptedResume
    assert "REST APIs" in user
    assert "Diseñé la API." in user
    assert "English" in user
    for private in ["Ada Example", "ada@example.com", "900 000 000", "ada-example"]:
        assert private not in system + user


def test_the_same_language_again_returns_what_there_is_and_costs_nothing(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    model = use(FakeLLMClient(answer(client)))
    first = generate(client, posting).json()

    second = generate(client, posting).json()

    assert (second["id"], second["generated"]) == (first["id"], False)
    assert len(model.calls) == 1


def generate_during(
    client: TestClient, model: BlockedLLMClient, posting: int, *requests: dict[str, Any]
):
    """Send requests while the model writes a resume for the posting.

    Args:
        requests: What generate() takes; for the same posting unless it says so.

    Returns:
        What the first one was answered, and then the others.
    """
    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(generate, client, posting, regenerate=True)
        try:
            assert model.asked.wait(timeout=10)
            others = [
                generate(client, **{"posting": posting} | body) for body in requests
            ]
        finally:
            model.may_answer.set()
        return first.result(), *others


@pytest.mark.parametrize("body", [{}, {"regenerate": True}, {"language": "es"}])
def test_a_second_resume_is_refused_while_one_is_being_written(
    client: TestClient, session: Session, body: dict[str, Any]
):
    add_facts(client)
    posting = add_posting(session)
    model = BlockedLLMClient(answer(client))
    use(model)

    first, second = generate_during(client, model, posting, body)

    assert first.status_code == 200
    assert second.status_code == 409
    assert second.json() == {
        "detail": "a resume for this posting is already being written"
    }
    # The refused one was not paid for.
    assert len(model.calls) == 1


def test_while_one_is_written_another_posting_and_the_old_version_can_be_had(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    other = add_posting(session, key="initech|backend")
    use(FakeLLMClient(answer(client)))
    old = generate(client, posting).json()
    model = BlockedLLMClient(answer(client))
    use(model)

    first, same, another = generate_during(
        client, model, posting, {}, {"posting": other}
    )

    assert first.json()["id"] > old["id"]
    assert (same.json()["id"], same.json()["generated"]) == (old["id"], False)
    assert another.status_code == 200


def test_a_model_that_fails_leaves_the_posting_free_for_another_try(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    use(FakeLLMClient(error=LLMError("the model is overloaded")))
    assert generate(client, posting).status_code == 502
    use(FakeLLMClient(answer(client)))

    assert generate(client, posting).status_code == 200


@pytest.mark.parametrize("body", [{"regenerate": True}, {"language": "es"}])
def test_regenerating_or_another_language_adds_a_version(
    client: TestClient, session: Session, body: dict[str, Any]
):
    add_facts(client)
    posting = add_posting(session)
    model = use(FakeLLMClient(answer(client)))
    first = generate(client, posting).json()

    second = generate(client, posting, **body).json()

    assert second["id"] > first["id"]
    assert len(model.calls) == 2


@pytest.mark.parametrize(
    ("body", "why"),
    [
        ({"note": "Say API in full."}, "a note is only sent when regenerating"),
        ({"regenerate": True, "note": " "}, "at least 1 character"),
    ],
    ids=["without regenerating", "empty"],
)
def test_a_note_is_some_text_sent_when_regenerating(
    client: TestClient, session: Session, body: dict[str, Any], why: str
):
    add_facts(client)
    model = use(FakeLLMClient(answer(client)))

    response = generate(client, add_posting(session), **body)

    assert response.status_code == 422
    assert why in response.json()["detail"][0]["msg"]
    assert model.calls == []


def test_a_note_revises_the_latest_version_with_the_facts_it_was_written_from(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    written = answer(client)
    use(FakeLLMClient(written.model_copy(update={"headline": "First Developer"})))
    generate(client, posting)
    unknown = AdaptedEntry(id=999, bullets=[])
    use(FakeLLMClient(written.model_copy(update={"projects": [unknown]})))
    latest = generate(client, posting, regenerate=True).json()
    use(FakeLLMClient(written.model_copy(update={"headline": "Desarrolladora Go"})))
    generate(client, posting, language="es")
    # Saving the job again gives its bullets new ids.
    (job,) = client.get("/api/facts").json()["experiences"]
    client.put(
        f"/api/experiences/{job['id']}", json={**JOB, "bullets": ["Migré la base."]}
    )
    model = use(FakeLLMClient(written))

    revised = generate(client, posting, regenerate=True, note="Say API in full.")

    ((system, user, _),) = model.calls
    assert "Revising:" in system
    current = client.get(f"/api/resume-versions/{latest['id']}").json()
    as_printed = json.dumps(current["content"], ensure_ascii=False, indent=1)
    assert f"Current version:\n{as_printed}\n\n" in user
    assert user.endswith("Note from the candidate:\nSay API in full.")
    for elsewhere in ["First Developer", "Desarrolladora Go", '"id": 999']:
        assert elsewhere not in user
    assert "Diseñé la API." in user
    assert "Migré la base." not in user
    new = client.get(f"/api/resume-versions/{revised.json()['id']}").json()
    assert new["facts"] == current["facts"]
    # Its bullet is one of those facts, and so it is printed.
    assert new["content"]["experiences"][0]["bullets"][0]["text"] == "Designed the API."
    assert new["validation"] == {"ok": True, "issues": []}


def test_a_note_with_no_version_goes_with_the_facts_there_are(
    client: TestClient, session: Session
):
    add_facts(client)
    model = use(FakeLLMClient(answer(client)))

    generate(client, add_posting(session), regenerate=True, note="Say API in full.")

    ((_, user, _),) = model.calls
    assert "Current version:" not in user
    assert user.endswith("Note from the candidate:\nSay API in full.")


def test_regenerating_with_no_note_sends_no_version(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    model = use(FakeLLMClient(answer(client)))
    generate(client, posting)

    generate(client, posting, regenerate=True)

    user = model.calls[-1][1]
    assert "Current version:" not in user
    assert "Note from the candidate:" not in user


def test_a_posting_without_a_language_gets_the_facts_one(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))

    response = generate(client, add_posting(session, language=None))

    assert response.json()["language"] == "es"


def test_editing_the_facts_later_does_not_change_the_resume(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    version = generate(client, add_posting(session)).json()["id"]

    client.put("/api/profile", json={**PROFILE, "email": "new@example.com"})

    assert "ada@example.com" in pdf_text(client, version)


def test_without_a_job_or_a_project_no_resume_is_paid_for(
    client: TestClient, session: Session
):
    client.put("/api/profile", json=PROFILE)
    model = use(FakeLLMClient())

    response = generate(client, add_posting(session))

    assert response.status_code == 409
    assert response.json()["detail"] == (
        "add a job or a project to your resume before generating one"
    )
    assert model.calls == []


def test_a_failed_call_is_recorded_and_saves_no_resume(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    usage = (LLMUsage("claude-opus-5-5", 100, 16000, None, None),)
    use(FakeLLMClient(error=LLMError("the answer was cut short", usage)))

    response = generate(client, posting)

    assert response.status_code == 502
    assert response.json()["detail"] == "the answer was cut short"
    (call,) = calls(session)
    assert (call.task, call.job_posting_id, call.tokens_out, call.error) == (
        "resume",
        posting,
        16000,
        "the answer was cut short",
    )
    assert session.scalars(select(ResumeVersionRow)).all() == []


def test_what_cannot_be_adapted_does_not_call_the_model(
    client: TestClient, session: Session
):
    model = use(FakeLLMClient())
    posting = add_posting(session, description=None)

    without_profile = generate(client, posting)
    add_facts(client)
    without_description = generate(client, posting)
    unknown = generate(client, posting + 1)

    assert without_profile.status_code == 409
    assert "profile" in without_profile.json()["detail"]
    assert without_description.status_code == 409
    assert "description" in without_description.json()["detail"]
    assert unknown.status_code == 404
    assert model.calls == []


def test_a_generated_resume_is_validated(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client, bullet="Designed the API in 40 days.")))

    body = generate(client, add_posting(session)).json()

    (job,) = client.get("/api/facts").json()["experiences"]
    issue = {
        "severity": "blocking",
        "code": "invented_number",
        "field": f"exp:{job['bullets'][0]['id']}",
        "message": "40 is not in the original bullet.",
        "found": "40",
        "elsewhere": False,
    }
    assert body["validation"] == {"ok": False, "issues": [issue]}
    version = session.get(ResumeVersionRow, body["id"])
    assert version is not None
    assert version.validation_json == {"issues": [issue]}


def test_an_honest_resume_is_ok(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))

    body = generate(client, add_posting(session)).json()

    assert body["validation"] == {"ok": True, "issues": []}


def test_a_stored_resume_comes_with_its_report(client: TestClient, session: Session):
    add_facts(client)
    posting = add_posting(session)
    model = use(FakeLLMClient(answer(client, bullet="Designed the API in 40 days.")))
    first = generate(client, posting).json()

    second = generate(client, posting).json()

    assert second["generated"] is False
    assert second["validation"] == first["validation"]
    assert len(model.calls) == 1


def test_a_report_from_before_it_kept_what_was_found(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    use(FakeLLMClient(answer(client)))
    version = session.get(ResumeVersionRow, generate(client, posting).json()["id"])
    assert version is not None
    old = {
        "severity": "blocking",
        "code": "invented_number",
        "field": "summary",
        "message": "4 appears nowhere in your facts.",
    }
    version.validation_json = {"issues": [old]}
    session.commit()

    body = generate(client, posting).json()

    (issue,) = body["validation"]["issues"]
    assert issue == {**old, "found": None, "elsewhere": False}


def test_a_resume_from_before_the_validator_has_no_report(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    session.add(
        ResumeVersionRow(
            job_posting_id=posting, language="en", content_json={}, facts_json={}
        )
    )
    session.commit()
    model = use(FakeLLMClient())

    body = generate(client, posting).json()

    assert body["validation"] is None
    assert model.calls == []


def versions(client: TestClient, posting: int) -> list[dict[str, Any]]:
    response = client.get("/api/resume-versions", params={"job_posting_id": posting})
    assert response.status_code == 200, response.text
    return response.json()


def test_the_versions_of_a_posting_are_listed_newest_first(
    client: TestClient, session: Session
):
    add_facts(client)
    posting = add_posting(session)
    other = add_posting(session, key="initech|backend")
    model = use(FakeLLMClient(answer(client)))
    english = generate(client, posting).json()
    spanish = generate(client, posting, language="es").json()
    generate(client, other)

    listed = versions(client, posting)

    assert [version["id"] for version in listed] == [spanish["id"], english["id"]]
    assert listed[1] == {
        name: english[name]
        for name in [
            "id",
            "job_posting_id",
            "language",
            "model",
            "prompt_version",
            "created_at",
            "edited_at",
        ]
    }
    assert versions(client, 999) == []
    assert len(model.calls) == 3


def test_the_versions_are_listed_for_a_posting_only(client: TestClient):
    assert client.get("/api/resume-versions").status_code == 422


def test_a_version_comes_whole_as_it_prints(client: TestClient, session: Session):
    add_facts(client)
    facts = client.get("/api/facts").json()
    adapted = answer(client, bullet="Designed the API in 40 days.")
    # A project the facts lack: the PDF leaves it out, and so does the content.
    unknown = adapted.model_copy(update={"projects": [AdaptedEntry(id=99, bullets=[])]})
    use(FakeLLMClient(unknown))
    generated = generate(client, add_posting(session)).json()
    (job,) = facts["experiences"]
    client.put(f"/api/experiences/{job['id']}", json={**JOB, "bullets": ["Otro."]})

    response = client.get(f"/api/resume-versions/{generated['id']}")

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == generated["id"]
    assert body["edited_at"] is None
    assert body["content"] == adapted.model_dump()
    # The facts it was generated from, not the ones there are now.
    assert body["facts"] == facts
    assert body["validation"] == generated["validation"]
    assert [issue["code"] for issue in body["validation"]["issues"]] == [
        "invented_number",
        "unknown_entry",
    ]
    assert body["pages"] == 1


def edit(client: TestClient, version: int, content: dict[str, Any]):
    return client.put(f"/api/resume-versions/{version}", json=content)


def test_a_version_is_edited_by_hand(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    generated = generate(client, add_posting(session)).json()
    content = client.get(f"/api/resume-versions/{generated['id']}").json()["content"]
    content["headline"] = "API Developer"
    content["experiences"][0]["bullets"][0]["text"] = "Designed the public API."

    response = edit(client, generated["id"], content)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["content"] == content
    assert body["edited_at"] is not None
    for unchanged in ["created_at", "model", "prompt_version"]:
        assert body[unchanged] == generated[unchanged]
    assert client.get(f"/api/resume-versions/{generated['id']}").json() == body
    assert "Designed the public API." in pdf_text(client, generated["id"])
    assert len(versions(client, generated["job_posting_id"])) == 1


QA_JOB = {**JOB, "role": "Analista QA", "company": "Globex", "bullets": ["Probé."]}


def content_of(client: TestClient, version: int) -> dict[str, Any]:
    return client.get(f"/api/resume-versions/{version}").json()["content"]


def job_ids(content: dict[str, Any]) -> list[int]:
    return [entry["id"] for entry in content["experiences"]]


def test_a_new_resume_has_every_job_in_the_order_of_the_facts(
    client: TestClient, session: Session
):
    add_facts(client)
    written = answer(client)
    qa = client.post("/api/experiences", json=QA_JOB).json()["id"]
    (acme,) = written.experiences
    ids = [job["id"] for job in client.get("/api/facts").json()["experiences"]]
    entries = {acme.id: acme, qa: AdaptedEntry(id=qa, bullets=[])}
    posting = add_posting(session)

    use(FakeLLMClient(written))
    forgotten = generate(client, posting).json()["id"]
    backwards = [entries[job] for job in reversed(ids)]
    use(FakeLLMClient(written.model_copy(update={"experiences": backwards})))
    reordered = generate(client, posting, regenerate=True).json()["id"]

    assert job_ids(content_of(client, forgotten)) == ids
    assert job_ids(content_of(client, reordered)) == ids


def test_the_user_orders_the_jobs_and_leaves_some_out(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    client.post("/api/experiences", json=QA_JOB)
    version = generate(client, add_posting(session)).json()["id"]
    content = content_of(client, version)
    before = re.findall("Acme|Globex", pdf_text(client, version))

    content["experiences"].reverse()
    reordered = edit(client, version, content).json()["content"]
    after = re.findall("Acme|Globex", pdf_text(client, version))
    content["experiences"].pop()
    shorter = edit(client, version, content).json()["content"]

    assert job_ids(shorter) == job_ids(reordered)[:1]
    assert sorted(before) == ["Acme", "Globex"]
    assert after == before[::-1]
    assert re.findall("Acme|Globex", pdf_text(client, version)) == after[:1]


def test_a_note_keeps_the_jobs_as_the_user_left_them(
    client: TestClient, session: Session
):
    add_facts(client)
    # What it says of the job left out is not in the facts, nor is it printed.
    invented = answer(client, bullet="Designed the API in 40 days.")
    client.post("/api/experiences", json=QA_JOB)
    client.post("/api/experiences", json={**QA_JOB, "company": "Initech"})
    use(FakeLLMClient(invented))
    posting = add_posting(session)
    version = generate(client, posting).json()["id"]
    content = content_of(client, version)
    everyone = job_ids(content)
    acme = invented.experiences[0].id
    kept = [entry for entry in content["experiences"] if entry["id"] != acme][::-1]
    edit(client, version, {**content, "experiences": kept})

    revised = generate(client, posting, regenerate=True, note="Shorter.").json()
    again = generate(client, posting, regenerate=True).json()

    assert content_of(client, revised["id"])["experiences"] == kept
    assert revised["validation"] == {"ok": True, "issues": []}
    # With no note it is written again from the facts, with all of them.
    assert job_ids(content_of(client, again["id"])) == everyone
    assert again["validation"]["ok"] is False


def test_a_resume_comes_with_why_the_user_wants_the_job(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session, description="We need 5 years of REST APIs.")
    version = generate(client, posting).json()["id"]
    content = content_of(client, version)

    written = "You need 5 years of APIs.\n\nI designed 1 with 9 people."
    edited = edit(client, version, {**content, "interest": f" {written} "}).json()

    assert content["interest"] == "You need REST APIs, and I designed one."
    assert edited["content"]["interest"] == content_of(client, version)["interest"]
    assert edited["content"]["interest"] == written
    # What the posting says is told from what nobody said.
    assert [
        (issue["severity"], issue["field"], issue["found"])
        for issue in edited["validation"]["issues"]
    ] == [("warning", "interest", "5"), ("blocking", "interest", "9")]
    assert "9 people" not in pdf_text(client, version)


def test_a_blank_reason_is_none(client: TestClient, session: Session):
    add_facts(client)
    # As the client of a model reads it.
    blank = AdaptedResume.model_validate(
        answer(client).model_dump() | {"interest": " \n"}
    )
    use(FakeLLMClient(blank))

    version = generate(client, add_posting(session)).json()["id"]

    assert content_of(client, version)["interest"] == ""


def test_a_resume_may_say_nothing_of_why_the_user_wants_the_job(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    version = generate(client, add_posting(session)).json()["id"]

    response = edit(client, version, {**content_of(client, version), "interest": " "})

    assert response.status_code == 200, response.text
    assert response.json()["content"]["interest"] == ""


ADDED = {"source_id": "", "text": "Trained 4 developers."}


def test_a_bullet_is_added_by_hand(client: TestClient, session: Session):
    add_facts(client)
    facts = client.get("/api/facts").json()
    use(FakeLLMClient(answer(client)))
    version = generate(client, add_posting(session)).json()["id"]
    content = content_of(client, version)
    content["experiences"][0]["bullets"].append(ADDED)

    response = edit(client, version, content)

    assert response.status_code == 200, response.text
    body = response.json()
    assert client.get(f"/api/resume-versions/{version}").json() == body
    (first, added) = body["facts"]["experiences"][0]["bullets"]
    assert (first["added"], added["added"], added["text"]) == (
        False,
        True,
        ADDED["text"],
    )
    assert body["content"]["experiences"][0]["bullets"][1] == {
        "source_id": f"exp:{added['id']}",
        "text": ADDED["text"],
    }
    assert body["validation"] == {"ok": True, "issues": []}
    assert ADDED["text"] in pdf_text(client, version)
    # It is of this version, and not one more fact of the user's.
    assert client.get("/api/facts").json() == facts


def test_a_note_gives_the_model_the_added_bullet(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session)
    version = generate(client, posting).json()["id"]
    content = content_of(client, version)
    content["experiences"][0]["bullets"].append(ADDED)
    edited = edit(client, version, content).json()
    reworded = AdaptedResume.model_validate(edited["content"])
    reworded.experiences[0].bullets[1].text = "Coached 4 developers."
    model = use(FakeLLMClient(reworded))

    revised = generate(client, posting, regenerate=True, note="Say coached.").json()

    ((_, user, _),) = model.calls
    facts_sent = user.split("Current version:")[0]
    assert ADDED["text"] in facts_sent
    assert revised["validation"] == {"ok": True, "issues": []}
    assert "Coached 4 developers." in pdf_text(client, revised["id"])
    new = client.get(f"/api/resume-versions/{revised['id']}").json()
    assert new["facts"] == edited["facts"]


def added_to(version: dict[str, Any]) -> list[tuple[int, str]]:
    return [
        (bullet["id"], bullet["text"])
        for bullet in version["facts"]["experiences"][0]["bullets"]
        if bullet["added"]
    ]


# The first is the one printed, and so the one the user saw.
def test_a_bullet_that_a_model_listed_twice_is_not_the_users_word(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session)
    version = generate(client, posting).json()["id"]
    content = content_of(client, version)
    content["experiences"][0]["bullets"].append(ADDED)
    twice = AdaptedResume.model_validate(
        edit(client, version, content).json()["content"]
    )
    bullets = twice.experiences[0].bullets
    bullets.append(bullets[1].model_copy(update={"text": "Coached 4 developers."}))
    bullets[1].text = "Coached 40 developers."
    use(FakeLLMClient(twice))
    revised = generate(client, posting, regenerate=True, note="Coached.").json()["id"]

    shown = content_of(client, revised)
    saved = edit(client, revised, {**shown, "headline": "Developer"}).json()

    assert [text for _, text in added_to(saved)] == [ADDED["text"]]
    assert [issue["found"] for issue in saved["validation"]["issues"]] == ["40"]


# The screen compares a version with the one before by the ids.
def test_a_bullet_added_to_another_version_has_another_id(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session)

    def add_to(version: int, text: str) -> list[tuple[int, str]]:
        content = content_of(client, version)
        content["experiences"][0]["bullets"].append({"source_id": "", "text": text})
        return added_to(edit(client, version, content).json())

    first = generate(client, posting).json()["id"]
    second = generate(client, posting, regenerate=True).json()["id"]
    ids = [
        add_to(first, "Trained 4.")[-1][0],
        add_to(second, "Hired 2.")[-1][0],
        add_to(first, "Wrote 3.")[-1][0],
    ]

    assert len(set(ids)) == 3


# Each edit adds to the facts of the version as it reads them: one that did not
# wait would write over what the other added.
def test_two_edits_at_once_lose_no_added_bullet(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    version = generate(client, add_posting(session)).json()["id"]
    content = content_of(client, version)
    content["experiences"][0]["bullets"].append(ADDED)
    row = session.get_one(ResumeVersionRow, version)
    facts = copy.deepcopy(row.facts_json)
    bullets = facts["experiences"][0]["bullets"]
    bullets.append({"id": 900, "text": "Hired 2 people.", "added": True})
    row.facts_json = facts
    session.flush()

    response = meet(session, lambda: edit(client, version, content))

    texts = [
        bullet["text"]
        for bullet in response.json()["facts"]["experiences"][0]["bullets"]
        if bullet["added"]
    ]
    assert texts == ["Hired 2 people.", ADDED["text"]]


def apply(client: TestClient, posting: int, version: int) -> int:
    body = {"status": "applied", "resume_version_id": version, "notes": None}
    response = client.post(f"/api/jobs/{posting}/application", json=body)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_a_resume_that_was_sent_cannot_be_edited(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session)
    sent = generate(client, posting).json()["id"]
    other = generate(client, posting, regenerate=True).json()["id"]
    before = client.get(f"/api/resume-versions/{sent}").json()
    content = before["content"] | {"headline": "API Developer"}

    application = apply(client, posting, sent)
    refused = edit(client, sent, content)

    assert before["sent"] is False
    assert refused.status_code == 409
    assert refused.json()["detail"] == (
        "this resume was sent with your application: regenerate it to change it"
    )
    assert client.get(f"/api/resume-versions/{sent}").json() == before | {"sent": True}
    assert "Backend Developer" in pdf_text(client, sent)
    # Only the one sent: the others of the posting are still drafts.
    assert edit(client, other, content).json()["sent"] is False

    client.delete(f"/api/applications/{application}")

    assert edit(client, sent, content).json()["content"]["headline"] == "API Developer"


def test_a_resume_that_was_sent_can_be_generated_again(
    client: TestClient, session: Session
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    posting = add_posting(session)
    sent = generate(client, posting).json()["id"]
    apply(client, posting, sent)

    again = generate(client, posting, regenerate=True, note="Shorter.").json()

    assert again["id"] != sent
    assert client.get(f"/api/resume-versions/{again['id']}").json()["sent"] is False
    assert client.get(f"/api/resume-versions/{sent}").json()["sent"] is True


def test_an_edited_version_is_validated_again(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client, bullet="Designed the API in 40 days.")))
    generated = generate(client, add_posting(session)).json()
    content = client.get(f"/api/resume-versions/{generated['id']}").json()["content"]
    assert generated["validation"]["ok"] is False

    content["experiences"][0]["bullets"][0]["text"] = "Designed the API."
    fixed = edit(client, generated["id"], content).json()
    content["headline"] = "Backend Developer with Kotlin"
    broken = edit(client, generated["id"], content).json()

    assert fixed["validation"] == {"ok": True, "issues": []}
    assert [issue["code"] for issue in broken["validation"]["issues"]] == [
        "undeclared_tech"
    ]
    stored = session.get(ResumeVersionRow, generated["id"])
    assert stored is not None
    session.refresh(stored)
    assert stored.validation_json == {"issues": broken["validation"]["issues"]}


@pytest.mark.parametrize(
    ("change", "where"),
    [
        (lambda c: c["experiences"][0]["bullets"][0].update(text=" "), "text"),
        (lambda c: c.update(headline=""), "headline"),
        (lambda c: c.pop("translations"), "translations"),
        (lambda c: c.update(notes="mine"), "notes"),
    ],
    ids=["empty bullet", "empty headline", "a field left out", "a field of more"],
)
def test_an_edit_is_the_whole_resume_with_no_empty_text(
    client: TestClient, session: Session, change, where: str
):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    generated = generate(client, add_posting(session)).json()
    content = client.get(f"/api/resume-versions/{generated['id']}").json()["content"]
    change(content)

    response = edit(client, generated["id"], content)

    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"][-1] == where


def test_an_empty_summary_is_no_summary(client: TestClient, session: Session):
    add_facts(client)
    use(FakeLLMClient(answer(client)))
    generated = generate(client, add_posting(session)).json()
    content = client.get(f"/api/resume-versions/{generated['id']}").json()["content"]

    response = edit(client, generated["id"], {**content, "summary": ""})

    assert response.status_code == 200, response.text


def test_an_unknown_version_is_not_found(client: TestClient):
    assert client.get("/api/resume-versions/999.pdf").status_code == 404
    assert edit(client, 999, answer_shape()).status_code == 404
    response = client.get("/api/resume-versions/999")
    # And not FastAPI's own 404, for a route that does not exist.
    assert response.status_code == 404
    assert response.json() == {"detail": "resume version 999 not found"}


class Watching(FakeLLMClient):
    """A model that notes how many connections wait inside a transaction while it
    writes: a call takes some 20 seconds."""

    def __init__(self, answer: AdaptedResume, engine: Engine) -> None:
        super().__init__(answer)
        self.engine = engine
        self.waiting: int | None = None

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        with self.engine.connect() as connection:
            self.waiting = connection.scalar(
                text(
                    "SELECT count(*) FROM pg_stat_activity"
                    " WHERE datname = current_database()"
                    " AND state = 'idle in transaction'"
                )
            )
        return super().complete_structured(
            system=system, user=user, schema=schema, max_tokens=max_tokens
        )


def test_no_transaction_stays_open_while_the_model_writes(
    client: TestClient, session: Session, sync_engine: Engine
):
    add_facts(client)
    posting = add_posting(session)
    session.close()
    model = use(Watching(answer(client), sync_engine))

    assert generate(client, posting).status_code == 200

    assert model.waiting == 0
