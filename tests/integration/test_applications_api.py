"""The user's applications, against a real Postgres."""

from datetime import UTC, datetime
from typing import Any

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    ApplicationStatusChangeRow,
    JobPostingRow,
    ResumeVersionRow,
)
from tests.integration.database import meet

APPLIED = {"status": "applied", "resume_version_id": None, "notes": None}


def add_posting(session: Session, title: str = "Backend Engineer", **fields) -> int:
    posting = JobPostingRow(
        canonical_key=f"acme|{title}",
        company="Acme",
        title=title,
        url="https://jobs.example/1",
        **fields,
    )
    session.add(posting)
    session.commit()
    return posting.id


def add_version(session: Session, posting: int) -> int:
    version = ResumeVersionRow(
        job_posting_id=posting, language="en", content_json={}, facts_json={}
    )
    session.add(version)
    session.commit()
    return version.id


def apply(client: TestClient, posting: int, **fields) -> dict[str, Any]:
    response = client.post(f"/api/jobs/{posting}/application", json=APPLIED | fields)
    assert response.status_code == 201, response.text
    return response.json()


def save(client: TestClient, application: dict[str, Any], **fields) -> dict[str, Any]:
    response = client.put(
        f"/api/applications/{application['id']}", json=APPLIED | fields
    )
    assert response.status_code == 200, response.text
    return response.json()


def listed(client: TestClient, **params) -> list[str]:
    response = client.get("/api/jobs", params=params)
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["items"]]


def statuses(application: dict[str, Any]) -> list[str]:
    return [change["status"] for change in application["history"]]


# Recording


def test_an_application_is_stored_with_the_resume_sent_and_its_first_status(
    client, session
):
    posting = add_posting(session)
    sent = add_version(session, posting)

    recorded = apply(client, posting, resume_version_id=sent, notes="  By email. ")

    [change] = recorded.pop("history")
    assert change == {"status": "applied", "changed_at": recorded["applied_at"]}
    assert datetime.fromisoformat(recorded.pop("applied_at")).tzinfo is not None
    assert recorded == {
        "id": 1,
        "job_posting_id": posting,
        "resume_version_id": sent,
        "status": "applied",
        "notes": "By email.",
    }


def test_the_posting_comes_with_its_application(client, session):
    posting = add_posting(session)
    before = client.get(f"/api/jobs/{posting}").json()

    recorded = apply(client, posting)

    assert before["application"] is None
    assert client.get(f"/api/jobs/{posting}").json()["application"] == recorded


def test_a_closed_posting_can_have_an_application(client, session):
    closed = add_posting(session, is_open=False)

    assert apply(client, closed)["status"] == "applied"


def test_a_posting_has_one_application_at_most(client, session):
    posting = add_posting(session)
    recorded = apply(client, posting)

    response = client.post(f"/api/jobs/{posting}/application", json=APPLIED)

    assert response.status_code == 409
    assert response.json() == {
        "detail": f"posting {posting} already has an application"
    }
    assert client.get(f"/api/jobs/{posting}").json()["application"] == recorded


def test_applying_to_an_unknown_posting_is_a_404(client):
    response = client.post("/api/jobs/999/application", json=APPLIED)

    assert response.status_code == 404
    assert response.json() == {"detail": "posting 999 not found"}


# Saving


def test_a_new_status_is_added_to_the_history(client, session):
    recorded = apply(client, add_posting(session))

    save(client, recorded, status="interview")
    saved = save(client, recorded, status="rejected")

    assert saved["status"] == "rejected"
    assert statuses(saved) == ["applied", "interview", "rejected"]
    dates = [datetime.fromisoformat(one["changed_at"]) for one in saved["history"]]
    assert dates == sorted(set(dates))
    assert saved["applied_at"] == recorded["applied_at"]


def test_saving_the_same_status_adds_nothing_to_the_history(client, session):
    posting = add_posting(session)
    sent = add_version(session, posting)
    recorded = apply(client, posting)

    saved = save(client, recorded, resume_version_id=sent, notes="They called.")

    assert saved == recorded | {"resume_version_id": sent, "notes": "They called."}


def test_saving_replaces_the_application_whole(client, session):
    posting = add_posting(session)
    sent = add_version(session, posting)
    recorded = apply(client, posting, resume_version_id=sent, notes="By email.")

    saved = save(client, recorded)

    assert (saved["resume_version_id"], saved["notes"]) == (None, None)


@pytest.mark.parametrize("missing", ["status", "resume_version_id", "notes"])
def test_a_field_left_out_is_a_422_and_changes_nothing(client, session, missing):
    posting = add_posting(session)
    recorded = apply(client, posting, notes="By email.")
    body = {field: value for field, value in APPLIED.items() if field != missing}

    response = client.put(f"/api/applications/{recorded['id']}", json=body)

    assert response.status_code == 422
    assert client.get(f"/api/jobs/{posting}").json()["application"] == recorded


def test_an_unknown_status_is_a_422(client, session):
    posting = add_posting(session)

    response = client.post(
        f"/api/jobs/{posting}/application", json=APPLIED | {"status": "seen"}
    )

    assert response.status_code == 422


def test_saving_an_unknown_application_is_a_404(client):
    response = client.put("/api/applications/999", json=APPLIED)

    assert response.status_code == 404
    assert response.json() == {"detail": "application 999 not found"}


# The resume sent


def test_the_resume_sent_has_to_be_one_of_the_posting(client, session):
    posting = add_posting(session)
    of_another = add_version(session, add_posting(session, "Data Engineer"))
    body = APPLIED | {"resume_version_id": of_another}

    recording = client.post(f"/api/jobs/{posting}/application", json=body)
    recorded = apply(client, posting)
    saving = client.put(f"/api/applications/{recorded['id']}", json=body)

    for response in (recording, saving):
        assert response.status_code == 404
        assert response.json() == {
            "detail": f"posting {posting} has no resume version {of_another}"
        }
    assert client.get(f"/api/jobs/{posting}").json()["application"] == recorded


# The list


@pytest.mark.parametrize("status", ["seen", "dismissed"])
def test_a_posting_with_an_application_is_in_no_list(client, session, status):
    posting = add_posting(session, status=status)

    apply(client, posting)

    assert listed(client) == []
    assert listed(client, status=status) == []
    assert client.get(f"/api/jobs/{posting}").json()["status"] == status


# Every application


def test_every_application_is_listed_the_latest_first(client, session):
    # Closed and published long ago: no profile shows it, but the user applied.
    first = add_posting(
        session,
        "Data Engineer",
        is_open=False,
        posted_at=datetime(2020, 1, 1, tzinfo=UTC),
    )
    second = add_posting(session)
    sent = add_version(session, second)
    add_posting(session, "Not applied to")
    older = apply(client, first)
    newer = apply(client, second, resume_version_id=sent)
    save(client, older, status="interview")

    applications = client.get("/api/applications").json()

    assert applications == [
        {
            "id": newer["id"],
            "job_posting_id": second,
            "title": "Backend Engineer",
            "company": "Acme",
            "is_open": True,
            "status": "applied",
            "applied_at": newer["applied_at"],
            "resume_version_id": sent,
        },
        {
            "id": older["id"],
            "job_posting_id": first,
            "title": "Data Engineer",
            "company": "Acme",
            "is_open": False,
            "status": "interview",
            "applied_at": older["applied_at"],
            "resume_version_id": None,
        },
    ]


def test_with_no_applications_the_list_is_empty(client, session):
    add_posting(session)

    response = client.get("/api/applications")

    assert (response.status_code, response.json()) == (200, [])


# Deleting


def test_deleting_an_application_brings_its_posting_back(client, session):
    posting = add_posting(session, status="seen")
    recorded = apply(client, posting)
    save(client, recorded, status="interview")

    response = client.delete(f"/api/applications/{recorded['id']}")

    assert response.status_code == 204
    assert client.get(f"/api/jobs/{posting}").json()["application"] is None
    assert listed(client, status="seen") == ["Backend Engineer"]
    for table in (ApplicationRow, ApplicationStatusChangeRow):
        assert session.scalar(select(func.count()).select_from(table)) == 0


def test_deleting_an_unknown_application_is_a_404(client):
    response = client.delete("/api/applications/999")

    assert response.status_code == 404
    assert response.json() == {"detail": "application 999 not found"}


def test_two_applications_to_a_posting_at_once_store_one(client, session):
    posting = add_posting(session)
    session.add(ApplicationRow(job_posting_id=posting, status="applied"))
    session.flush()

    response = meet(
        session,
        lambda: client.post(f"/api/jobs/{posting}/application", json=APPLIED),
    )

    assert response.status_code == 409
    assert response.json() == {
        "detail": f"posting {posting} already has an application"
    }
    assert session.scalar(select(func.count()).select_from(ApplicationRow)) == 1
