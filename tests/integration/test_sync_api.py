"""POST /api/sync and GET /api/sync/runs, against a real Postgres.

What a sync stores and closes is tested in test_sync_jobs.py; here, that the
API runs it, and that only one runs at a time.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from threading import Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    SearchProfileRow,
    SourceRow,
    SyncRunRow,
)
from jobradar.adapters.sources.himalayas import HimalayasSource
from jobradar.api.dependencies import job_sources
from jobradar.api.main import app
from jobradar.domain.entities import JobData, RawJob
from tests.fakes import FakeSource

POSTING = JobData(
    company="Acme",
    title="Backend Engineer",
    url="https://getonboard.example/backend-engineer",
    description_md="We build our API with Python.",
    region_hint=None,
    eligibility=None,
    remote_modality=None,
    salary_raw=None,
    posted_at=datetime.now(UTC) - timedelta(days=1),
    expires_at=None,
    language="en",
    seniority_hint=None,
    applications_count=None,
    source_slug="getonboard",
)


def use_sources(*sources) -> None:
    """Make the API sync these; the client fixture undoes it."""
    app.dependency_overrides[job_sources] = lambda: sources


def runs(client: TestClient) -> list[dict]:
    response = client.get("/api/sync/runs")
    assert response.status_code == 200, response.text
    return response.json()


def add_run(session: Session, slug: str, **fields) -> None:
    source_id = session.scalar(select(SourceRow.id).where(SourceRow.slug == slug))
    session.add(SyncRunRow(source_id=source_id, **fields))
    session.commit()


def test_a_sync_stores_the_postings_and_returns_its_summary(client):
    use_sources(FakeSource("getonboard", [("1", POSTING)]))

    response = client.post("/api/sync")

    assert response.status_code == 200
    assert response.json() == {
        "sources": [
            {
                "slug": "getonboard",
                "run_status": "ok",
                "postings_seen": 1,
                "error": None,
                "closing": "evaluated",
                "open_sightings": 1,
                "missing": 0,
            }
        ],
        "new_postings": 1,
        "closed_postings": 0,
        "orphans_closed": 0,
    }
    [item] = client.get("/api/jobs").json()["items"]
    assert item["title"] == "Backend Engineer"


def test_a_source_that_fails_is_reported_and_the_rest_is_stored(client):
    use_sources(
        FakeSource("getonboard", [("1", POSTING)]),
        FakeSource("himalayas", error=TimeoutError("feed timed out")),
    )

    response = client.post("/api/sync")

    assert response.status_code == 200
    assert [
        (source["slug"], source["run_status"], source["error"])
        for source in response.json()["sources"]
    ] == [
        ("getonboard", "ok", None),
        ("himalayas", "failed", "TimeoutError: feed timed out"),
    ]
    assert client.get("/api/jobs").json()["total"] == 1


class _BlockedSource(FakeSource):
    """A source whose fetch waits until the test lets it finish."""

    def __init__(self) -> None:
        super().__init__("getonboard", [("1", POSTING)])
        self.fetching = Event()
        self.may_finish = Event()

    def fetch(self) -> list[RawJob]:
        self.fetching.set()
        assert self.may_finish.wait(timeout=10)
        return super().fetch()


def test_a_second_sync_is_refused_while_one_is_running(client):
    source = _BlockedSource()
    use_sources(source)

    with ThreadPoolExecutor(max_workers=1) as pool:
        first = pool.submit(client.post, "/api/sync")
        try:
            assert source.fetching.wait(timeout=10)
            second = client.post("/api/sync")
            runs_meanwhile = runs(client)
        finally:
            source.may_finish.set()

    assert second.status_code == 409
    assert second.json() == {"detail": "a sync is already running"}
    # The refused one neither started a run nor touched the one in progress.
    assert [run["status"] for run in runs_meanwhile] == ["running"]
    assert first.result().status_code == 200
    assert client.post("/api/sync").status_code == 200


def test_a_run_left_running_by_a_sync_that_died_is_marked_failed(client, session):
    add_run(session, "getonboard", status="running")

    assert client.post("/api/sync").status_code == 200

    [run] = runs(client)
    assert run["status"] == "failed"
    assert run["finished_at"] is not None
    assert run["error"] == "interrupted: a later sync found it still running"


def test_runs_lists_the_latest_twenty_newest_first(client, session):
    start = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
    for hour in range(21):
        add_run(
            session,
            "getonboard" if hour % 2 else "himalayas",
            status="ok",
            started_at=start + timedelta(hours=hour),
            finished_at=start + timedelta(hours=hour, seconds=8),
            postings_seen=hour,
        )

    listed = runs(client)

    assert [run["postings_seen"] for run in listed] == list(range(20, 0, -1))
    assert {**listed[0], "id": None} == {
        "id": None,
        "source": "himalayas",
        "status": "ok",
        "started_at": "2026-12-02T08:00:00Z",
        "finished_at": "2026-12-02T08:00:08Z",
        "postings_seen": 20,
        "error": None,
    }


def test_runs_leaves_out_a_source_no_sync_reads_anymore(client, session):
    add_run(session, "getonboard", status="ok")
    add_run(session, "weworkremotely", status="failed", error="feed timed out")

    assert [run["source"] for run in runs(client)] == ["getonboard"]


# Himalayas has over 100,000 postings: it is asked only for those of one place.
@pytest.mark.parametrize("country", ["EC", None])
def test_himalayas_is_asked_for_the_country_of_the_default_profile(session, country):
    default = session.scalars(
        select(SearchProfileRow).where(SearchProfileRow.is_default)
    ).one()
    default.country = country
    session.add(
        SearchProfileRow(
            name="Another",
            include_keywords=[],
            exclude_keywords=[],
            exclude_seniority=[],
            country="DE",
        )
    )
    session.flush()

    [himalayas] = [
        source for source in job_sources(session) if isinstance(source, HimalayasSource)
    ]

    assert himalayas.country == country
