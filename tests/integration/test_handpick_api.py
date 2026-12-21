"""The postings the user sends from LinkedIn, against a real Postgres."""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    JobPostingRow,
    JobPostingSourceRow,
    SourceRow,
)
from jobradar.application.sync_jobs import sync
from jobradar.domain.entities import JobData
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
