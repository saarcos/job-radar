"""The first facts of the user, read by a model and stored once reviewed."""

import io
from typing import Any

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfWriter
from sqlalchemy import select
from sqlalchemy.orm import Session
from weasyprint import HTML

from jobradar.adapters.persistence.models import LLMCallRow, ProfileRow
from jobradar.api.dependencies import import_model
from jobradar.api.main import app
from jobradar.domain.imported_facts import ImportedFacts
from jobradar.ports.llm import LLMError, LLMUsage
from tests.fakes import FakeLLMClient
from tests.integration.database import meet

RESUME = """
<h1>Ada Example</h1><p>Backend Developer · Lima · ada@example.com</p>
<h2>Experience</h2><h3>Acme, Backend Developer</h3><p>Mar 2021 – Present</p>
<ul><li>Built a billing service in Python that handles 40,000 invoices a month.</li>
<li>Cut the nightly import from 3 hours to 20 minutes.</li></ul>
<h2>Skills</h2><p>Languages: Python, TypeScript</p>
"""
TYPED = (
    "hi im ada, backend dev in lima. since march 2021 im at acme, made the billing"
    " service in python, it does 40000 invoices a month. also cut an import from"
    " 3 hours to 20 minutes"
)
# What a model would answer to either of them.
ANSWER: dict[str, Any] = {
    "profile": {
        "full_name": "Ada Example",
        "headline": "Backend Developer",
        "location": "Lima",
        "email": "ada@example.com",
        "phone": "",
        "links": [],
        "facts_language": "en",
        "summary": "",
    },
    "experiences": [
        {
            "role": "Backend Developer",
            "company": "Acme",
            "location": "",
            "dates": "Mar 2021 – Present",
            "start_date": "2021-03",
            "end_date": "",
            "current": True,
            "stack": ["Python"],
            "bullets": [
                "Built a billing service in Python that handles 40,000 invoices"
                " a month."
            ],
            "questions": ["How many clients use it?"],
        }
    ],
    "projects": [],
    "education": [],
    "skills": [{"category": "Languages", "name": "Python"}],
    "certifications": [],
}
# The same, as the user confirms it.
REVIEWED: dict[str, Any] = {
    "profile": ANSWER["profile"] | {"phone": None, "summary": None},
    "experiences": [
        {
            "role": "Backend Developer",
            "company": "Acme",
            "location": None,
            "start_date": "2021-03",
            "end_date": None,
            "stack": ["Python"],
            "bullets": ["Built the billing service.", "Cut an import to 20 minutes."],
        },
        {
            "role": "Junior Developer",
            "company": "Globex",
            "location": None,
            "start_date": "2019-01",
            "end_date": "2021-02",
            "stack": [],
            "bullets": [],
        },
    ],
    "projects": [
        {
            "name": "Radar",
            "kind": None,
            "repo_url": None,
            "live_url": None,
            "stack": [],
            "bullets": ["Reads two sources."],
        }
    ],
    "education": [
        {
            "degree": "B.Sc.",
            "institution": "MIT",
            "location": None,
            "graduation_date": None,
        }
    ],
    "skills": [
        {"category": "Languages", "name": "Python"},
        {"category": "Languages", "name": "Go"},
    ],
    "certifications": [
        {"name": "CKA", "issuer": "CNCF", "issued_date": None, "url": None}
    ],
}
EMPTY: dict[str, Any] = {name: [] for name in ANSWER} | {"profile": None}


def pdf(body: str = RESUME) -> bytes:
    return HTML(string=body).write_pdf()


def use(model: FakeLLMClient) -> FakeLLMClient:
    app.dependency_overrides[import_model] = lambda: model
    return model


@pytest.fixture
def model(client: TestClient) -> FakeLLMClient:
    return use(FakeLLMClient(ImportedFacts.model_validate(ANSWER)))


def upload(client: TestClient, data: bytes):
    files = {"file": ("resume.pdf", data, "application/pdf")}
    return client.post("/api/facts/import", files=files)


def type_in(client: TestClient, text: str):
    return client.post("/api/facts/import/text", json={"text": text})


def confirm(client: TestClient, **changes: Any):
    return client.post("/api/facts/import/confirm", json=REVIEWED | changes)


def facts(client: TestClient) -> dict[str, Any]:
    return client.get("/api/facts").json()


def calls(session: Session) -> list[LLMCallRow]:
    return list(session.scalars(select(LLMCallRow)))


# The draft


def test_a_pdf_comes_back_as_a_draft_and_nothing_is_stored(client, session, model):
    response = upload(client, pdf())

    assert response.status_code == 200, response.text
    assert response.json() == {"facts": ANSWER, "doubts": []}
    ((system, user, schema),) = model.calls
    assert "Cut the nightly import from 3 hours to 20 minutes." in user
    assert "exactly as it is written" in system
    assert schema is ImportedFacts
    assert facts(client) == EMPTY
    # It was paid for, and for no posting.
    (call,) = calls(session)
    assert (call.task, call.job_posting_id) == ("import", None)


def test_what_the_user_types_comes_back_as_a_draft(client, session, model):
    response = type_in(client, TYPED)

    assert response.status_code == 200, response.text
    assert response.json() == {"facts": ANSWER, "doubts": []}
    ((system, user, _),) = model.calls
    assert TYPED in user
    assert "exactly as it is written" not in system
    assert facts(client) == EMPTY
    assert [call.task for call in calls(session)] == ["import"]


def test_what_the_model_changed_comes_with_the_draft(client, model):
    changed = RESUME.replace("40,000", "400").replace("Acme", "Globex")

    doubts = upload(client, pdf(changed)).json()["doubts"]

    assert [doubt["text"] for doubt in doubts] == [
        ANSWER["experiences"][0]["bullets"][0],
        "Acme",
    ]


def test_a_model_that_fails_is_recorded_and_leaves_no_draft(client, session):
    usage = (LLMUsage("fake", 900, 0, None, None),)
    use(FakeLLMClient(error=LLMError("the model declined to answer", usage)))

    response = type_in(client, TYPED)

    assert response.status_code == 502
    (call,) = calls(session)
    assert (call.tokens_in, call.error) == (900, "the model declined to answer")


# What is not worth a call


@pytest.mark.parametrize(
    ("data", "reason"),
    [
        (b"a letter", "the PDF cannot be read: it is not a PDF, or it is damaged"),
        (b"%PDF-" + b"0" * 5_000_000, "the PDF is larger than 5 MB"),
        (
            pdf("<p>Ada Example</p>"),
            "that is too little to write a resume from: 30 words or more",
        ),
        (
            pdf(f"<p>{'word ' * 6100}</p>"),
            "that is too long for a resume: 30,000 characters at most",
        ),
    ],
)
def test_a_pdf_of_no_use_is_a_422_that_costs_nothing(client, model, data, reason):
    response = upload(client, data)

    assert response.status_code == 422
    assert response.json() == {"detail": reason}
    assert model.calls == []


def test_a_scan_is_a_422_that_says_so_in_a_code_of_its_own(client, model):
    writer = PdfWriter()
    writer.add_blank_page(width=595, height=842)
    scan = io.BytesIO()
    writer.write(scan)

    response = upload(client, scan.getvalue())

    assert response.status_code == 422
    assert response.json() == {
        "detail": "the PDF cannot be read: it has no text, so it is probably a scan",
        "code": "no_text",
    }
    assert model.calls == []


def test_a_refused_key_is_a_502_that_says_so_in_a_code_of_its_own(client):
    refused = LLMError("Anthropic refused ANTHROPIC_API_KEY", code="refused_key")
    use(FakeLLMClient(error=refused))

    response = type_in(client, TYPED)

    assert response.status_code == 502
    assert response.json() == {
        "detail": "Anthropic refused ANTHROPIC_API_KEY",
        "code": "refused_key",
    }


@pytest.mark.parametrize("text", ["", "im a dev", "word " * 29, "word " * 6001])
def test_a_text_of_no_use_is_a_422_that_costs_nothing(client, model, text):
    assert type_in(client, text).status_code == 422
    assert model.calls == []


def test_thirty_words_are_enough(client, model):
    assert type_in(client, "word " * 30).status_code == 200


def test_with_facts_there_is_nothing_to_import(client, model):
    skills = [{"category": "Languages", "name": "Python"}]
    client.put("/api/skills", json=skills)

    answers = [upload(client, pdf()), type_in(client, TYPED), confirm(client)]

    assert [answer.status_code for answer in answers] == [409, 409, 409]
    assert model.calls == []
    assert facts(client)["profile"] is None


# Storing it


def test_what_was_reviewed_is_stored_whole_and_in_order(client):
    response = confirm(client)

    assert response.status_code == 201, response.text
    stored = facts(client)
    assert response.json() == stored
    assert stored["profile"] == REVIEWED["profile"]
    assert [job["company"] for job in stored["experiences"]] == ["Acme", "Globex"]
    assert [bullet["text"] for bullet in stored["experiences"][0]["bullets"]] == [
        "Built the billing service.",
        "Cut an import to 20 minutes.",
    ]
    assert [project["name"] for project in stored["projects"]] == ["Radar"]
    assert [degree["degree"] for degree in stored["education"]] == ["B.Sc."]
    assert [skill["name"] for skill in stored["skills"]] == ["Python", "Go"]
    assert [one["name"] for one in stored["certifications"]] == ["CKA"]


def test_a_new_item_goes_after_the_imported_ones(client):
    confirm(client)

    client.post("/api/experiences", json=REVIEWED["experiences"][0] | {"company": "X"})

    companies = [job["company"] for job in facts(client)["experiences"]]
    assert companies == ["Acme", "Globex", "X"]


def test_one_wrong_field_stores_nothing_and_says_where_it_is(client):
    jobs = [REVIEWED["experiences"][0], REVIEWED["experiences"][1] | {"role": " "}]

    response = confirm(client, experiences=jobs)

    assert response.status_code == 422
    (problem,) = response.json()["detail"]
    assert problem["loc"] == ["body", "experiences", 1, "role"]
    assert facts(client) == EMPTY


def test_a_resume_needs_a_job_or_a_project(client):
    refused = confirm(client, experiences=[], projects=[])

    assert refused.status_code == 422
    assert "add a job or a project" in refused.json()["detail"][0]["msg"]
    assert confirm(client, experiences=[]).status_code == 201


@pytest.mark.parametrize("field", REVIEWED)
def test_a_part_left_out_is_a_422(client, field):
    body = {name: value for name, value in REVIEWED.items() if name != field}

    response = client.post("/api/facts/import/confirm", json=body)

    assert response.status_code == 422
    assert facts(client) == EMPTY


def test_two_first_resumes_at_once_store_one(client, session):
    first = REVIEWED["profile"] | {"full_name": "Grace Example"}
    session.add(ProfileRow(**first))
    session.flush()

    response = meet(session, lambda: confirm(client))

    assert response.status_code == 409
    assert response.json() == {"detail": "you already have a resume: edit it instead"}
    assert facts(client) == EMPTY | {"profile": first}
