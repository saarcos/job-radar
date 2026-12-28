"""The sync pipeline, against a real Postgres.

Sources are FakeSources with the slugs seeded by the migrations, so priority
and enabled come from the sources table as in a real sync: getonboard (0),
himalayas (4) and remotive, which is disabled.
"""

from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    JobPostingRow,
    JobPostingSourceRow,
    SyncRunRow,
)
from jobradar.adapters.persistence.repositories.postings import source_id_of
from jobradar.application.sync_jobs import SourceSummary, sync
from jobradar.domain.entities import JobData
from jobradar.domain.region import WORLDWIDE, Eligibility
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
        "eligibility": None,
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


def himalayas(*postings: tuple[str, JobData], error: Exception | None = None):
    return FakeSource("himalayas", postings, error)


def test_a_sync_can_bring_more_than_a_statement_takes(session):
    # 65,535 values: the job pages of companies bring some 6,000 postings.
    many = [(str(n), job(f"Engineer {n}")) for n in range(4500)]

    summary = sync(session, [getonboard(*many)])

    assert summary.new_postings == 4500
    assert count(session, "job_posting_sources") == 4500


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
        himalayas(("w1", job("Data Engineer", "himalayas"))),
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
            himalayas(
                ("w1", job("Backend Engineer", "himalayas")),
                ("w2", job("Data Engineer", "himalayas")),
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
            himalayas(
                (
                    "w1",
                    job(
                        "Backend Engineer (Remote)",
                        "himalayas",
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
    # Only the second one says when it expires.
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


def test_eligibility_is_stored_and_refreshed_on_every_run(session: Session):
    residents = Eligibility(
        regions=frozenset({"central_america"}), countries=frozenset({"PE", "EC"})
    )

    sync(session, [getonboard(("1", job(eligibility=residents)))])
    [stored] = postings(session)
    assert (stored.eligible_regions, stored.eligible_countries) == (
        ["central_america"],
        ["EC", "PE"],
    )

    sync(session, [getonboard(("1", job(eligibility=WORLDWIDE)))])
    [refreshed] = postings(session)
    # An empty list, not NULL: the source does say, and says no country.
    assert (refreshed.eligible_regions, refreshed.eligible_countries) == (
        ["worldwide"],
        [],
    )


def test_unknown_eligibility_is_stored_as_null(session: Session):
    sync(session, [getonboard(("1", job(eligibility=None)))])

    [posting] = postings(session)
    assert (posting.eligible_regions, posting.eligible_countries) == (None, None)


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
    assert summary.sources == (
        SourceSummary("getonboard", "ok", 2, None, "evaluated", 2, 0),
    )


def test_a_failed_run_is_recorded_and_the_other_source_still_syncs(session: Session):
    summary = sync(
        session,
        [
            getonboard(error=RuntimeError("feed down")),
            himalayas(("w1", job("Data Engineer", "himalayas"))),
        ],
    )

    assert [(r.status, r.postings_seen, r.error) for r in runs(session)] == [
        ("failed", 0, "RuntimeError: feed down"),
        ("ok", 1, None),
    ]
    assert all(run.finished_at is not None for run in runs(session))
    assert [s.external_id for s in sightings(session)] == ["w1"]
    assert summary.sources == (
        SourceSummary(
            "getonboard",
            "failed",
            0,
            "RuntimeError: feed down",
            "never_succeeded",
            0,
            0,
        ),
        SourceSummary("himalayas", "ok", 1, None, "evaluated", 1, 0),
    )


@pytest.mark.parametrize(
    "url",
    [
        "https://evil.example/backend-engineer",
        "https://getonboard.example.evil.example/backend-engineer",
        "https://getonboard.example@evil.example/backend-engineer",
        # A browser goes to evil.example: it reads the backslash as a slash.
        r"https://evil.example\@getonboard.example/backend-engineer",
        "http://getonboard.example/backend-engineer",
        "javascript:alert(1)",
    ],
)
def test_a_link_that_leaves_the_site_of_the_source_fails_its_run(
    session: Session, url: str
):
    sync(session, [getonboard(("1", job("Backend Engineer")))])

    summary = sync(
        session,
        [
            getonboard(
                ("1", job("Backend Engineer", url=url)), ("2", job("Data Engineer"))
            ),
            himalayas(("w1", job("Frontend Engineer", "himalayas"))),
        ],
    )

    error = f"ValueError: 1 links to {url!r}, not to https://getonboard.example/"
    assert [(s.run_status, s.error) for s in summary.sources] == [
        ("failed", error),
        ("ok", None),
    ]
    assert [(s.external_id, s.url) for s in sightings(session)] == [
        ("1", "https://getonboard.example/backend-engineer"),
        ("w1", "https://himalayas.example/frontend-engineer"),
    ]
    assert all(posting.is_open for posting in postings(session))


def test_a_run_whose_postings_cannot_be_stored_ends_failed(session: Session):
    # "xx" breaks the CHECK on job_postings.language, so storing fails after
    # both fetches succeeded. Neither run may stay 'ok' without its sightings.
    with pytest.raises(IntegrityError):
        sync(
            session,
            [
                getonboard(("1", job(language="xx"))),
                himalayas(("w1", job("Data Engineer", "himalayas"))),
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


# Closing. Each sync stands for one day. A source keeps listing some postings
# while it drops others, so its share of missing sightings stays at or below
# half and closing is evaluated; tests where a posting must stay open assert
# that, or the 50% cut could keep it open for the wrong reason.


def listing(source: str, *titles: str) -> FakeSource:
    # The title doubles as external id: the same title is the same listing
    # from one sync to the next.
    return FakeSource(source, [(title, job(title, source)) for title in titles])


def posting(session: Session, title: str) -> JobPostingRow:
    query = select(JobPostingRow).where(JobPostingRow.title == title)
    return session.scalars(query).one()


def closing(summary, slug: str) -> tuple[str, int, int]:
    [source] = [s for s in summary.sources if s.slug == slug]
    return source.closing, source.open_sightings, source.missing


def test_a_posting_one_of_its_two_sources_stops_listing_stays_open(session: Session):
    sync(
        session,
        [
            listing("getonboard", "Backend Engineer", "Frontend Engineer"),
            listing("himalayas", "Frontend Engineer", "Data Engineer"),
        ],
    )

    summary = sync(
        session,
        [
            listing("getonboard", "Backend Engineer"),
            listing("himalayas", "Frontend Engineer", "Data Engineer"),
        ],
    )

    assert closing(summary, "getonboard") == ("evaluated", 2, 1)
    assert posting(session, "Frontend Engineer").is_open


def test_a_posting_no_source_lists_anymore_is_closed(session: Session):
    sync(
        session,
        [
            listing("getonboard", "Backend Engineer", "Frontend Engineer"),
            listing("himalayas", "Frontend Engineer", "Data Engineer"),
        ],
    )

    summary = sync(
        session,
        [
            listing("getonboard", "Backend Engineer"),
            listing("himalayas", "Data Engineer"),
        ],
    )

    closed = posting(session, "Frontend Engineer")
    assert not closed.is_open
    assert closed.closed_at is not None
    assert (summary.closed_postings, summary.orphans_closed) == (1, 0)
    assert posting(session, "Backend Engineer").is_open


def test_sightings_that_died_on_different_days_close_the_posting(session: Session):
    # Day 2: Get on Board drops Frontend Engineer, Himalayas still lists
    # it, which refreshes job_postings.last_seen_at. Day 3: Himalayas
    # drops it too, and Get on Board fails, so its cutoff stays at day 2. Each
    # sighting is dead by its own source's cutoff. Closing that read
    # job_postings.last_seen_at instead would keep it open: day 2 is not
    # before Get on Board's cutoff.
    sync(
        session,
        [
            listing("getonboard", "Backend Engineer", "Frontend Engineer"),
            listing("himalayas", "Frontend Engineer", "Data Engineer"),
        ],
    )
    sync(
        session,
        [
            listing("getonboard", "Backend Engineer"),
            listing("himalayas", "Frontend Engineer", "Data Engineer"),
        ],
    )

    sync(
        session,
        [
            getonboard(error=RuntimeError("feed down")),
            listing("himalayas", "Data Engineer"),
        ],
    )

    assert not posting(session, "Frontend Engineer").is_open


def test_a_future_expiry_date_vetoes_closing_and_a_past_one_does_not(
    session: Session,
):
    now = datetime.now(UTC)
    slug = "himalayas"
    keep = [
        ("w3", job("Data Engineer", slug)),
        ("w4", job("DevOps Engineer", slug)),
    ]
    sync(
        session,
        [
            himalayas(
                (
                    "w1",
                    job("Backend Engineer", slug, expires_at=now + timedelta(days=20)),
                ),
                (
                    "w2",
                    job("Frontend Engineer", slug, expires_at=now - timedelta(days=1)),
                ),
                *keep,
            )
        ],
    )

    summary = sync(session, [himalayas(*keep)])

    assert closing(summary, slug) == ("evaluated", 4, 2)
    assert posting(session, "Backend Engineer").is_open
    assert not posting(session, "Frontend Engineer").is_open


def test_a_failed_run_closes_nothing(session: Session):
    sync(session, [listing("getonboard", "Backend Engineer")])

    summary = sync(session, [getonboard(error=RuntimeError("feed down"))])

    assert posting(session, "Backend Engineer").is_open
    assert summary.closed_postings == 0


def test_a_source_that_never_ran_well_is_not_evaluated(session: Session):
    summary = sync(
        session,
        [
            getonboard(error=RuntimeError("feed down")),
            listing("himalayas", "Data Engineer"),
        ],
    )

    assert closing(summary, "getonboard") == ("never_succeeded", 0, 0)
    assert closing(summary, "himalayas") == ("evaluated", 1, 0)


def test_more_than_half_missing_closes_nothing_of_that_source(session, caplog):
    four = ("Backend Engineer", "Frontend Engineer", "Data Engineer", "QA Engineer")
    sync(session, [listing("getonboard", *four)])

    summary = sync(session, [listing("getonboard", "Backend Engineer")])

    assert closing(summary, "getonboard") == ("too_many_missing", 4, 3)
    assert all(posting(session, title).is_open for title in four)
    assert "getonboard" in caplog.text


def test_exactly_half_missing_still_closes(session: Session):
    four = ("Backend Engineer", "Frontend Engineer", "Data Engineer", "QA Engineer")
    sync(session, [listing("getonboard", *four)])

    summary = sync(session, [listing("getonboard", "Backend Engineer", "QA Engineer")])

    assert closing(summary, "getonboard") == ("evaluated", 4, 2)
    assert not posting(session, "Frontend Engineer").is_open
    assert not posting(session, "Data Engineer").is_open


def test_postings_closed_earlier_do_not_trip_the_cut(session: Session):
    # Counting every sighting of the source, the four already closed by the
    # fifth sync would be 4 of 7 stale: over half, so nothing would ever close
    # again. Counting only open postings, DevOps is 1 of 4 missing.
    days = [
        ("Backend", "Frontend"),
        ("Backend", "Frontend", "Data", "DevOps"),
        ("Data", "DevOps", "QA"),
        ("DevOps", "QA", "Mobile"),
        ("QA", "Mobile", "Platform"),
    ]
    for titles in days:
        summary = sync(session, [listing("getonboard", *titles)])

    assert closing(summary, "getonboard") == ("evaluated", 4, 1)
    assert not posting(session, "DevOps").is_open


def test_a_closed_posting_that_comes_back_is_reopened(session: Session):
    sync(session, [listing("getonboard", "Backend Engineer", "Frontend Engineer")])
    sync(session, [listing("getonboard", "Backend Engineer")])
    assert not posting(session, "Frontend Engineer").is_open

    sync(session, [listing("getonboard", "Backend Engineer", "Frontend Engineer")])

    reopened = posting(session, "Frontend Engineer")
    assert reopened.is_open
    assert reopened.closed_at is None


# Orphans: the source renames posting 123, so its sighting moves to a new
# posting and the old one may be left with none.

KEEPER = ("1", job("Backend Engineer"))


def test_a_renamed_posting_leaves_its_old_posting_closed(session: Session):
    sync(session, [getonboard(KEEPER, ("123", job("Frontend Engineer")))])

    summary = sync(session, [getonboard(KEEPER, ("123", job("Frontend Developer")))])

    renamed = posting(session, "Frontend Developer")
    assert renamed.is_open
    [sighting] = [s for s in sightings(session) if s.external_id == "123"]
    assert sighting.job_posting_id == renamed.id
    assert not posting(session, "Frontend Engineer").is_open
    assert (summary.orphans_closed, summary.closed_postings) == (1, 0)


def test_a_renamed_posting_another_source_still_lists_stays_open(session: Session):
    other = himalayas(("w1", job("Frontend Engineer", "himalayas")))
    sync(session, [getonboard(KEEPER, ("123", job("Frontend Engineer"))), other])

    summary = sync(
        session, [getonboard(KEEPER, ("123", job("Frontend Developer"))), other]
    )

    assert posting(session, "Frontend Engineer").is_open
    assert posting(session, "Frontend Developer").is_open
    assert summary.orphans_closed == 0


def test_a_rename_undone_reopens_the_old_posting_and_closes_the_new(
    session: Session,
):
    sync(session, [getonboard(KEEPER, ("123", job("Frontend Engineer")))])
    sync(session, [getonboard(KEEPER, ("123", job("Frontend Developer")))])

    summary = sync(session, [getonboard(KEEPER, ("123", job("Frontend Engineer")))])

    assert posting(session, "Frontend Engineer").is_open
    assert not posting(session, "Frontend Developer").is_open
    assert summary.orphans_closed == 1


def add_retired_listing(session: Session, title: str) -> None:
    """The posting, as We Work Remotely listed it when a sync still read it."""
    source_id = source_id_of(session, "weworkremotely")
    session.add_all(
        [
            SyncRunRow(source_id=source_id, status="ok"),
            JobPostingSourceRow(
                job_posting_id=posting(session, title).id,
                source_id=source_id,
                external_id=title,
                url="https://weworkremotely.example/1",
                payload_json={},
                content_hash="a",
                expires_at=datetime.now(UTC) + timedelta(days=20),
            ),
        ]
    )
    session.commit()


def test_what_a_retired_source_listed_keeps_no_posting_open(session: Session):
    sync(session, [listing("himalayas", "Backend Engineer", "Data Engineer")])
    add_retired_listing(session, "Data Engineer")

    summary = sync(session, [listing("himalayas", "Backend Engineer")])

    assert not posting(session, "Data Engineer").is_open
    assert summary.closed_postings == 1


# One the migration left open, for whoever adapted a resume for it.
def test_a_posting_only_a_retired_source_listed_is_not_closed(session: Session):
    session.add(
        JobPostingRow(
            canonical_key="acme::qa", company="Acme", title="QA", url="https://a"
        )
    )
    session.flush()
    add_retired_listing(session, "QA")

    sync(session, [listing("himalayas", "Backend Engineer")])

    assert posting(session, "QA").is_open
