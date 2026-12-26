"""The postings the user sends from LinkedIn, against a real Postgres."""

from datetime import UTC, datetime
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    JobPostingRow,
    JobPostingSourceRow,
    ResumeVersionRow,
    SearchProfileRow,
    SourceRow,
)
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.application.sync_jobs import sync
from jobradar.domain.entities import JobData
from jobradar.ports.llm import LLMUsage
from tests.fakes import FakeSource

READ = {
    "job_id": "4012345678",
    "title": "Backend Engineer",
    "company": "Acme",
    "location": "Quito, Pichincha, Ecuador",
    "workplace_type": "Remote",
    "description_html": "<p>You will build <strong>our API</strong> with Python.</p>",
}


def send(client: TestClient, **changes):
    return client.post("/api/jobs/linkedin", json=READ | changes)


def getonboard(*titles: str) -> FakeSource:
    """Get on Board, listing one posting of Acme per title."""
    return FakeSource(
        "getonboard",
        [
            (
                title,
                JobData(
                    company="Acme",
                    title=title,
                    url=f"https://getonboard.example/{title.replace(' ', '-')}",
                    description_md="As Get on Board tells it.",
                    region_hint="Remote",
                    eligibility=None,
                    remote_modality="fully_remote",
                    salary_raw="3000 - 4000",
                    posted_at=datetime(2026, 12, 1, 12, 0, tzinfo=UTC),
                    expires_at=None,
                    language="en",
                    seniority_hint="senior",
                    applications_count=12,
                    source_slug="getonboard",
                ),
            )
            for title in titles
        ],
    )


def postings(session: Session) -> list[JobPostingRow]:
    session.expire_all()
    return list(session.scalars(select(JobPostingRow).order_by(JobPostingRow.id)))


def sightings(session: Session) -> list[tuple[int, str, str]]:
    """The posting, the source and the external id of each sighting."""
    query = (
        select(
            JobPostingSourceRow.job_posting_id,
            SourceRow.slug,
            JobPostingSourceRow.external_id,
        )
        .join(SourceRow, SourceRow.id == JobPostingSourceRow.source_id)
        .order_by(JobPostingSourceRow.id)
    )
    return [tuple(row) for row in session.execute(query)]


# Sending one


def test_a_new_posting_is_stored_as_the_page_says_it(client, session):
    response = send(client)

    assert response.status_code == 201, response.text
    [stored] = postings(session)
    assert response.json() == {"id": stored.id, "new": True}
    assert stored.title == "Backend Engineer"
    assert stored.company == "Acme"
    assert stored.url == "https://www.linkedin.com/jobs/view/4012345678/"
    assert stored.description_md == "You will build **our API** with Python."
    assert stored.region_hint == "Quito, Pichincha, Ecuador"
    assert stored.remote_modality == "Remote"
    assert stored.language == "en"
    assert stored.status == "new"
    assert stored.is_open
    assert stored.posted_at is None
    assert stored.expires_at is None
    assert stored.eligible_regions is None
    assert stored.eligible_countries is None
    assert stored.salary_raw is None
    assert stored.seniority_hint is None
    assert stored.applications_count is None
    assert sightings(session) == [(stored.id, "linkedin", "4012345678")]


def test_the_same_posting_again_is_not_another_one(client, session):
    first = send(client)

    again = send(client)

    assert again.status_code == 200, again.text
    assert again.json() == {"id": first.json()["id"], "new": False}
    assert len(postings(session)) == 1
    assert len(sightings(session)) == 1


# Otherwise its resume would stay with a posting that nobody lists.
def test_a_posting_renamed_on_linkedin_is_still_the_same_one(client, session):
    first = send(client)

    again = send(client, title="Senior Backend Engineer")

    assert again.status_code == 200, again.text
    assert again.json() == {"id": first.json()["id"], "new": False}
    [stored] = postings(session)
    assert stored.title == "Backend Engineer"
    assert sightings(session) == [(stored.id, "linkedin", "4012345678")]


# With a posting another source lists


def test_a_posting_of_another_source_keeps_what_that_source_says(client, session):
    sync(session, [getonboard("Backend Engineer")])
    [before] = postings(session)

    response = send(client)

    assert response.status_code == 200, response.text
    assert response.json() == {"id": before.id, "new": False}
    [stored] = postings(session)
    assert stored.description_md == "As Get on Board tells it."
    assert stored.url == "https://getonboard.example/Backend-Engineer"
    assert stored.posted_at == datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
    assert stored.region_hint == "Remote"
    assert stored.remote_modality == "fully_remote"
    assert stored.salary_raw == "3000 - 4000"
    assert stored.seniority_hint == "senior"
    assert stored.applications_count == 12
    assert [slug for _, slug, _ in sightings(session)] == ["getonboard", "linkedin"]


def test_sending_a_closed_posting_opens_it_again(client, session):
    others = ("Data Engineer", "QA Engineer")
    sync(session, [getonboard("Backend Engineer", *others)])
    sync(session, [getonboard(*others)])
    closed = postings(session)[0]
    assert not closed.is_open

    response = send(client)

    assert response.json() == {"id": closed.id, "new": False}
    reopened = postings(session)[0]
    assert reopened.is_open
    assert reopened.closed_at is None


# What a sync does with it


def test_no_sync_closes_a_posting_sent_by_hand(client, session):
    others = ("Data Engineer", "QA Engineer")
    sync(session, [getonboard("Backend Engineer", *others)])
    send(client)
    send(client, job_id="4099999999", title="Platform Engineer")

    # Get on Board no longer lists the first one, and never listed the second.
    summary = sync(session, [getonboard(*others)])

    assert summary.sources[0].closing == "evaluated"
    assert summary.sources[0].missing == 1
    assert summary.closed_postings == 0
    assert all(posting.is_open for posting in postings(session))


# What is refused


@pytest.mark.parametrize(
    "wrong",
    [
        {"job_id": ""},
        {"job_id": "40a"},
        {"job_id": "1" * 21},
        # Digits for Python, and not for an address of LinkedIn.
        {"job_id": "٤٠"},
        {"job_id": "4012345678\n"},
        {"title": "  "},
        {"title": "x" * 301},
        {"company": ""},
        {"company": "x" * 301},
        {"location": "x" * 301},
        {"workplace_type": "x" * 51},
        {"description_html": ""},
        {"description_html": "x" * 200_001},
        # Tags and no text: there is nothing to adapt a resume to.
        {"description_html": "<p><br></p>"},
        {"url": "https://evil.example/"},
    ],
    ids=lambda wrong: "-".join(f"{k}:{v[:12]!r}" for k, v in wrong.items()),
)
def test_a_posting_that_makes_no_sense_is_refused(client, session, wrong):
    response = send(client, **wrong)

    assert response.status_code == 422, response.text
    assert postings(session) == []
    assert sightings(session) == []


@pytest.mark.parametrize("missing", ["location", "workplace_type"])
def test_a_posting_can_leave_out_the_place_and_the_workplace(client, session, missing):
    response = send(client, **{missing: None})

    assert response.status_code == 201, response.text


# The list of what was sent


def titles(client: TestClient, **params) -> list[str]:
    response = client.get("/api/jobs", params={"handpicked": True} | params)
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["total"] >= len(body["items"])
    return [item["title"] for item in body["items"]]


def send_all(client: TestClient, *titles: str) -> list[int]:
    """Send one posting per title, in order, and return their ids."""
    ids = []
    for number, title in enumerate(titles, start=1):
        response = send(client, job_id=str(number), title=title)
        assert response.status_code == 201, response.text
        ids.append(response.json()["id"])
    return ids


def test_the_postings_sent_are_listed_the_latest_first(client, session):
    sync(session, [getonboard("Never sent")])
    send_all(client, "First", "Second", "Third")
    # Sending one again does not move it.
    send(client, job_id="1", title="First")

    assert titles(client) == ["Third", "Second", "First"]


def test_no_rule_of_a_profile_hides_a_posting_sent(client, session):
    profile = session.scalars(select(SearchProfileRow)).one()
    profile.include_keywords = ["cobol"]
    profile.languages = ["es"]
    session.commit()
    send_all(client, "Backend Engineer")

    assert titles(client) == ["Backend Engineer"]
    assert client.get("/api/jobs").json()["items"] == []


def test_a_posting_also_on_another_source_says_both(client, session):
    sync(session, [getonboard("Backend Engineer")])
    send(client)

    [item] = client.get("/api/jobs", params={"handpicked": True}).json()["items"]

    assert item["sources"] == ["getonboard", "linkedin"]


# LinkedIn often has the same opening once per city.
def test_a_posting_sent_from_two_addresses_is_listed_once(client):
    send(client, job_id="1")
    send(client, job_id="2")

    assert titles(client) == ["Backend Engineer"]


def test_the_status_filters_the_postings_sent(client):
    seen, dismissed, _ = send_all(client, "Seen", "Dismissed", "New")
    client.patch(f"/api/jobs/{seen}", json={"status": "seen"})
    client.patch(f"/api/jobs/{dismissed}", json={"status": "dismissed"})

    assert titles(client) == ["New", "Seen"]
    assert titles(client, status="new") == ["New"]
    assert titles(client, status="seen") == ["Seen"]
    assert titles(client, status="dismissed") == ["Dismissed"]


def test_a_posting_applied_to_is_not_among_the_sent(client):
    applied, _ = send_all(client, "Applied", "Not yet")
    response = client.post(
        f"/api/jobs/{applied}/application",
        json={"status": "applied", "resume_version_id": None, "notes": None},
    )
    assert response.status_code == 201, response.text

    assert titles(client) == ["Not yet"]


def test_the_postings_sent_are_paged(client):
    send_all(client, "First", "Second", "Third")

    page = client.get(
        "/api/jobs", params={"handpicked": True, "page": 2, "size": 2}
    ).json()

    assert [item["title"] for item in page["items"]] == ["First"]
    assert page["total"] == 3


def test_a_profile_and_the_postings_sent_cannot_be_asked_together(client):
    response = client.get("/api/jobs", params={"handpicked": True, "profile_id": 1})

    assert response.status_code == 422
    assert response.json() == {
        "detail": "profile_id and handpicked cannot go together: no profile filters"
        " the postings sent by hand"
    }


# Removing one


def remove(client: TestClient, posting_id: int):
    return client.delete(f"/api/jobs/{posting_id}/linkedin")


def test_a_posting_removed_is_closed_and_in_no_list(client, session):
    removed, _ = send_all(client, "Removed", "Kept")

    response = remove(client, removed)

    assert response.status_code == 204, response.text
    assert titles(client) == ["Kept"]
    assert [item["title"] for item in client.get("/api/jobs").json()["items"]] == [
        "Kept"
    ]
    # Closed and not deleted, as a sync does: its resumes point to it.
    stored = postings(session)[0]
    assert not stored.is_open
    assert stored.closed_at is not None
    assert [id for id, _, _ in sightings(session)] == [stored.id + 1]


def test_removing_takes_out_every_address_it_was_sent_from(client, session):
    posting_id = send(client, job_id="1").json()["id"]
    send(client, job_id="2")

    assert remove(client, posting_id).status_code == 204

    assert sightings(session) == []
    assert not postings(session)[0].is_open


def test_a_posting_removed_stays_open_while_another_source_lists_it(client, session):
    others = ("Data Engineer", "QA Engineer")
    sync(session, [getonboard("Backend Engineer", *others)])
    posting_id = send(client).json()["id"]

    assert remove(client, posting_id).status_code == 204

    assert postings(session)[0].is_open
    assert titles(client) == []
    # And from then on, it closes like any other.
    assert sync(session, [getonboard(*others)]).closed_postings == 1
    assert not postings(session)[0].is_open


def test_removing_keeps_the_resume_the_application_and_the_cost(client, session):
    posting_id = send(client).json()["id"]
    session.add(
        ResumeVersionRow(
            job_posting_id=posting_id, language="en", content_json={}, facts_json={}
        )
    )
    add_calls(
        session,
        "resume",
        posting_id,
        [LLMUsage("model-a", 1000, 200, Decimal("0.07"), "0.4.0")],
    )
    session.commit()
    client.post(
        f"/api/jobs/{posting_id}/application",
        json={"status": "applied", "resume_version_id": None, "notes": "By mail."},
    )

    assert remove(client, posting_id).status_code == 204

    detail = client.get(f"/api/jobs/{posting_id}").json()
    assert not detail["is_open"]
    assert detail["application"]["notes"] == "By mail."
    assert detail["spent_usd"] == "0.070000"
    versions = client.get("/api/resume-versions", params={"job_posting_id": posting_id})
    assert len(versions.json()) == 1


def test_a_posting_removed_comes_back_if_it_is_sent_again(client, session):
    posting_id = send(client).json()["id"]
    remove(client, posting_id)

    again = send(client)

    assert again.status_code == 200, again.text
    assert again.json() == {"id": posting_id, "new": False}
    assert postings(session)[0].is_open
    assert titles(client) == ["Backend Engineer"]


def test_only_a_posting_sent_from_linkedin_can_be_removed(client, session):
    sync(session, [getonboard("Backend Engineer")])
    [stored] = postings(session)

    never_sent, missing = remove(client, stored.id), remove(client, 999)

    assert never_sent.status_code == 404
    assert never_sent.json() == {
        "detail": f"posting {stored.id} was not sent from LinkedIn"
    }
    assert missing.status_code == 404
    assert missing.json() == {"detail": "posting 999 not found"}
    assert postings(session)[0].is_open


def test_the_list_says_how_many_years_a_posting_sent_by_hand_asks_for(client):
    send(client, description_html="<p>At least <b>3 years</b> of experience.</p>")

    [item] = client.get("/api/jobs", params={"handpicked": True}).json()["items"]

    assert (item["years"], item["place"]) == (3, None)
