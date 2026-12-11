"""The sync pipeline, against a real Postgres.

Sources are FakeSources with the slugs seeded by the migrations, so priority
and enabled come from the sources table as in a real sync: getonboard (0),
weworkremotely (1) and remotive, which is disabled.
"""

from datetime import UTC, datetime

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    JobPostingRow,
    JobPostingSourceRow,
    SyncRunRow,
)
from jobradar.application.sync_jobs import SourceSummary, sync
from jobradar.domain.entities import JobData
from tests.fakes import FakeSource

EXPIRES = datetime(2026, 12, 31, 17, 0, 25, tzinfo=UTC)


def job(
    title: str = "Backend Engineer", source: str = "getonboard", **fields
) -> JobData:
    values = {
        "company": "Acme",
        "title": title,
        "url": f"https://{source}.example/{title.lower().replace(' ', '-')}",
        "description_md": f"{title} at Acme, from {source}",
        "region_hint": None,
        "remote_modality": None,
        "salary_raw": None,
        "posted_at": datetime(2026, 12, 1, 12, 0, tzinfo=UTC),
        "expires_at": None,
        "language": "en",
        "seniority_hint": None,
        "applications_count": None,
        "source_slug": source,
    }
    return JobData(**(values | fields))


def getonboard(*postings: tuple[str, JobData], error: Exception | None = None):
    return FakeSource("getonboard", postings, error)


def weworkremotely(*postings: tuple[str, JobData], error: Exception | None = None):
    return FakeSource("weworkremotely", postings, error)


def count(session: Session, table: str) -> int:
    return session.scalar(text(f"SELECT count(*) FROM {table}"))


def postings(session: Session) -> list[JobPostingRow]:
    return list(session.scalars(select(JobPostingRow).order_by(JobPostingRow.id)))


def sightings(session: Session) -> list[JobPostingSourceRow]:
    query = select(JobPostingSourceRow).order_by(JobPostingSourceRow.id)
    return list(session.scalars(query))


def runs(session: Session) -> list[SyncRunRow]:
    return list(session.scalars(select(SyncRunRow).order_by(SyncRunRow.id)))


def test_a_second_run_with_the_same_postings_adds_no_rows(session: Session):
    sources = [
        getonboard(("1", job("Backend Engineer")), ("2", job("Frontend Engineer"))),
        weworkremotely(("w1", job("Data Engineer", "weworkremotely"))),
    ]

    first = sync(session, sources)
    second = sync(session, sources)

    assert first.new_postings == 3
    assert second.new_postings == 0
    assert count(session, "job_postings") == 3
    assert count(session, "job_posting_sources") == 3


def test_postings_never_outnumber_sightings(session: Session):
    sync(
        session,
        [
            getonboard(("1", job("Backend Engineer")), ("2", job("Frontend Engineer"))),
            weworkremotely(
                ("w1", job("Backend Engineer", "weworkremotely")),
                ("w2", job("Data Engineer", "weworkremotely")),
            ),
        ],
    )

    assert count(session, "job_postings") == 3
    assert count(session, "job_posting_sources") == 4


def test_a_posting_listed_by_both_sources_is_one_row_with_two_sightings(
    session: Session,
):
    sync(
        session,
        [
            getonboard(("1", job("Backend Engineer"))),
            # Same canonical key: "(Remote)" is decoration.
            weworkremotely(
                (
                    "w1",
                    job(
                        "Backend Engineer (Remote)",
                        "weworkremotely",
                        expires_at=EXPIRES,
                    ),
                )
            ),
        ],
    )

    [posting] = postings(session)
    assert posting.title == "Backend Engineer"
    assert posting.url == "https://getonboard.example/backend-engineer"
    assert posting.description_md == "Backend Engineer at Acme, from getonboard"
    # Get on Board publishes no expiry date; We Work Remotely does.
    assert posting.expires_at == EXPIRES
    # Each sighting keeps its own listing's expiry date.
    assert [(s.external_id, s.expires_at) for s in sightings(session)] == [
        ("1", None),
        ("w1", EXPIRES),
    ]
    assert {s.job_posting_id for s in sightings(session)} == {posting.id}


def test_sparse_fields_are_refreshed_on_every_run(session: Session):
    sync(session, [getonboard(("1", job(applications_count=3)))])
    sync(session, [getonboard(("1", job(applications_count=7)))])

    [posting] = postings(session)
    assert posting.applications_count == 7


def test_a_repeated_external_id_keeps_the_first_listing(session: Session):
    # A source paging a list that shifts can return one posting twice. The
    # second copy must not reach the postings either: a posting created for it
    # would have no sighting.
    sync(
        session,
        [getonboard(("1", job("Backend Engineer")), ("1", job("Frontend Engineer")))],
    )

    [posting] = postings(session)
    assert posting.title == "Backend Engineer"
    [sighting] = sightings(session)
    assert sighting.url == "https://getonboard.example/backend-engineer"


def test_same_company_and_title_twice_in_one_source_is_one_posting(session: Session):
    sync(
        session,
        [getonboard(("1", job("Backend Engineer")), ("2", job("Backend Engineer")))],
    )

    assert count(session, "job_postings") == 1
    assert [s.external_id for s in sightings(session)] == ["1", "2"]


def test_a_successful_run_is_recorded(session: Session):
    summary = sync(
        session,
        [getonboard(("1", job("Backend Engineer")), ("2", job("Frontend Engineer")))],
    )

    [run] = runs(session)
    assert (run.status, run.postings_seen, run.error) == ("ok", 2, None)
    assert run.finished_at is not None
    assert summary.sources == (SourceSummary("getonboard", "ok", 2, None),)


def test_a_failed_run_is_recorded_and_the_other_source_still_syncs(session: Session):
    summary = sync(
        session,
        [
            getonboard(error=RuntimeError("feed down")),
            weworkremotely(("w1", job("Data Engineer", "weworkremotely"))),
        ],
    )

    assert [(r.status, r.postings_seen, r.error) for r in runs(session)] == [
        ("failed", 0, "RuntimeError: feed down"),
        ("ok", 1, None),
    ]
    assert all(run.finished_at is not None for run in runs(session))
    assert [s.external_id for s in sightings(session)] == ["w1"]
    assert summary.sources == (
        SourceSummary("getonboard", "failed", 0, "RuntimeError: feed down"),
        SourceSummary("weworkremotely", "ok", 1, None),
    )


def test_a_run_whose_postings_cannot_be_stored_ends_failed(session: Session):
    # "xx" breaks the CHECK on job_postings.language, so storing fails after
    # both fetches succeeded. Neither run may stay 'ok' without its sightings.
    with pytest.raises(IntegrityError):
        sync(
            session,
            [
                getonboard(("1", job(language="xx"))),
                weworkremotely(("w1", job("Data Engineer", "weworkremotely"))),
            ],
        )

    assert [r.status for r in runs(session)] == ["failed", "failed"]
    assert all(r.error.startswith("IntegrityError: ") for r in runs(session))
    assert count(session, "job_postings") == 0
    assert count(session, "job_posting_sources") == 0


def test_the_status_the_user_set_survives_a_run(session: Session):
    sources = [getonboard(("1", job()))]
    sync(session, sources)
    session.execute(text("UPDATE job_postings SET status = 'dismissed'"))
    session.commit()

    sync(session, sources)

    [posting] = postings(session)
    assert posting.status == "dismissed"


def test_a_disabled_source_is_not_run(session: Session):
    summary = sync(session, [FakeSource("remotive", [("r1", job(source="remotive"))])])

    assert summary.sources == ()
    assert count(session, "sync_runs") == 0
    assert count(session, "job_postings") == 0
