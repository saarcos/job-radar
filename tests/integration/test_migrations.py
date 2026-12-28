"""Migrations, run against throwaway databases.

Alembic runs in a subprocess, like in the container and in the acceptance
criteria, pointed at TEST_DATABASE_URL. Every test drops and recreates that
database first, so each one starts from an empty database.
"""

import json

import pytest
from sqlalchemy import URL, text

from jobradar.adapters.persistence.models import Base
from jobradar.adapters.sources import sources_for
from tests.integration.database import alembic, connect, engine_for, recreate_database

POSTINGS_TABLES = {
    "sources",
    "sync_runs",
    "job_postings",
    "job_posting_sources",
    "search_profiles",
    "applications",
}

FACTS_TABLES = {
    "profile",
    "experiences",
    "experience_bullets",
    "projects",
    "project_bullets",
    "education",
    "skills",
    "certifications",
}

ALL_TABLES = (
    POSTINGS_TABLES
    | FACTS_TABLES
    | {"resume_versions", "llm_calls", "application_status_changes"}
    | {"posting_summaries"}
)


def tables(url: URL) -> set[str]:
    with connect(url) as conn:
        query = text("SELECT tablename FROM pg_tables WHERE schemaname = 'public'")
        return set(conn.scalars(query))


# Constraints and indexes as Postgres itself prints them from its catalog, so
# two databases built from different DDL text print them the same way.
DEFINITIONS = text(
    """
    SELECT conrelid::regclass::text, conname, pg_get_constraintdef(oid)
      FROM pg_constraint
     WHERE connamespace = 'public'::regnamespace
       AND conrelid::regclass::text <> 'alembic_version'
    UNION ALL
    SELECT tablename, indexname, indexdef
      FROM pg_indexes
     WHERE schemaname = 'public'
       AND tablename <> 'alembic_version'
    """
)


def definitions(url: URL) -> set[tuple[str, str, str]]:
    with connect(url) as conn:
        return {(table, name, sql) for table, name, sql in conn.execute(DEFINITIONS)}


@pytest.fixture
def empty_database(test_database_url: URL) -> URL:
    recreate_database(test_database_url)
    return test_database_url


@pytest.fixture
def models_database(test_database_url: URL) -> URL:
    """A second database, built from the models with create_all, no Alembic."""
    name = test_database_url.database or ""
    url = test_database_url.set(database=name.removesuffix("_test") + "_models_test")
    recreate_database(url)
    engine = engine_for(url)
    try:
        Base.metadata.create_all(engine)
    finally:
        engine.dispose()
    return url


def test_upgrade_downgrade_upgrade_from_an_empty_database(empty_database: URL):
    alembic(empty_database, "upgrade", "head")
    assert tables(empty_database) == ALL_TABLES | {"alembic_version"}

    alembic(empty_database, "downgrade", "base")
    assert tables(empty_database) == {"alembic_version"}

    alembic(empty_database, "upgrade", "head")
    assert tables(empty_database) == ALL_TABLES | {"alembic_version"}


def test_upgrade_at_head_does_nothing(empty_database: URL):
    first = alembic(empty_database, "upgrade", "head")
    second = alembic(empty_database, "upgrade", "head")

    # The first assertion keeps the second one from passing just because the
    # log stopped showing upgrades.
    assert "Running upgrade" in first
    assert "Running upgrade" not in second
    with connect(empty_database) as conn:
        assert conn.scalar(text("SELECT count(*) FROM sources")) == 7
        assert conn.scalar(text("SELECT count(*) FROM search_profiles")) == 1


# Until 010, only adapting a resume and importing the first one had called a
# model, and an import is for no posting.
def test_the_calls_before_010_say_what_they_were_for(empty_database: URL):
    alembic(empty_database, "upgrade", "009")
    engine = engine_for(empty_database)
    with engine.begin() as conn:
        conn.execute(
            text(
                """
                WITH posting AS (
                    INSERT INTO job_postings (canonical_key, company, title, url)
                    VALUES ('acme|one', 'Acme', 'One', 'https://jobs.example/1')
                    RETURNING id
                )
                INSERT INTO llm_calls
                    (model, job_posting_id, tokens_in, tokens_out, cost_usd, error)
                SELECT 'one', id, 10, 10, 0.07, NULL FROM posting
                UNION ALL SELECT 'two', id, 10, 10, 0.03, 'cut short' FROM posting
                UNION ALL SELECT 'three', NULL, 10, 10, 0.10, NULL
                """
            )
        )
    engine.dispose()

    alembic(empty_database, "upgrade", "head")

    with connect(empty_database) as conn:
        calls = conn.execute(
            text("SELECT model, task, cost_usd::float FROM llm_calls ORDER BY id")
        ).all()
    assert sorted(calls) == [
        ("one", "resume", 0.07),
        ("three", "import", 0.1),
        ("two", "resume", 0.03),
    ]


# Until 012, a resume printed every job in the order of the facts, whatever the
# model had answered. One that was sent has to go on printing the same.
def test_the_resumes_before_012_keep_the_jobs_they_printed(empty_database: URL):
    alembic(empty_database, "upgrade", "011")
    bullets = [{"source_id": "exp:7", "text": "Tested."}]
    content = {
        "headline": "QA",
        "experiences": [
            {"id": 2, "bullets": bullets},
            {"id": 99, "bullets": []},
            {"id": 1, "bullets": []},
            {"id": 2, "bullets": []},
        ],
        "projects": [{"id": 5, "bullets": []}, {"id": 4, "bullets": []}],
    }
    facts = {"experiences": [{"id": 3}, {"id": 1}, {"id": 2}]}
    engine = engine_for(empty_database)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO resume_versions (language, content_json, facts_json)"
                " VALUES ('en', :content, :facts)"
            ),
            {"content": json.dumps(content), "facts": json.dumps(facts)},
        )
    engine.dispose()

    alembic(empty_database, "upgrade", "012")

    with connect(empty_database) as conn:
        row = conn.execute(
            text("SELECT content_json, facts_json, edited_at FROM resume_versions")
        ).one()
    assert row.content_json == content | {
        "experiences": [
            {"id": 3, "bullets": []},
            {"id": 1, "bullets": []},
            {"id": 2, "bullets": bullets},
            {"id": 2, "bullets": []},
            {"id": 99, "bullets": []},
        ]
    }
    assert (row.facts_json, row.edited_at) == (facts, None)


def test_the_resumes_before_013_say_nothing_of_why_the_user_wants_the_job(
    empty_database: URL,
):
    alembic(empty_database, "upgrade", "012")
    engine = engine_for(empty_database)
    with engine.begin() as conn:
        conn.execute(
            text(
                "INSERT INTO resume_versions (language, content_json, facts_json)"
                """ VALUES ('en', '{"headline": "QA"}', '{}')"""
            )
        )
    alembic(empty_database, "upgrade", "head")
    with engine.begin() as conn:
        first = conn.scalar(text("SELECT content_json FROM resume_versions"))
        conn.execute(
            text(
                "UPDATE resume_versions"
                """ SET content_json = content_json || '{"interest": "You test."}'"""
            )
        )

    # Going back and forth loses nothing of what was written since.
    alembic(empty_database, "downgrade", "012")
    alembic(empty_database, "upgrade", "head")

    with engine.connect() as conn:
        again = conn.scalar(text("SELECT content_json FROM resume_versions"))
    engine.dispose()
    assert first == {"headline": "QA", "interest": ""}
    assert again == {"headline": "QA", "interest": "You test."}


# What was spent does not go with the feature that spent it.
def test_going_back_from_014_keeps_what_was_spent(empty_database: URL):
    alembic(empty_database, "upgrade", "head")
    with connect(empty_database) as conn:
        conn.execute(
            text(
                "INSERT INTO llm_calls (task, model, tokens_in, tokens_out, cost_usd)"
                " VALUES ('interest', 'a', 1, 1, 0.02)"
            )
        )
        conn.commit()

    alembic(empty_database, "downgrade", "013")

    with connect(empty_database) as conn:
        spent = conn.execute(text("SELECT task, cost_usd::float FROM llm_calls")).all()
    assert spent == [("summary", 0.02)]


def test_going_back_from_015_drops_what_himalayas_brought(empty_database: URL):
    alembic(empty_database, "upgrade", "head")
    with connect(empty_database) as conn:
        conn.execute(
            text(
                "INSERT INTO sync_runs (source_id, status)"
                " SELECT id, 'ok' FROM sources WHERE slug IN"
                " ('himalayas', 'getonboard')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO job_postings (canonical_key, company, title, url)"
                " VALUES ('acme::qa', 'Acme', 'QA', 'https://himalayas.app/qa')"
            )
        )
        conn.execute(
            text(
                "INSERT INTO job_posting_sources (job_posting_id, source_id,"
                " external_id, url, payload_json, content_hash)"
                " SELECT job_postings.id, sources.id, '1', job_postings.url, '{}', 'a'"
                " FROM job_postings, sources WHERE slug = 'himalayas'"
            )
        )
        conn.commit()

    alembic(empty_database, "downgrade", "014")

    with connect(empty_database) as conn:
        sources = conn.scalars(text("SELECT slug FROM sources ORDER BY priority")).all()
        runs = conn.scalar(text("SELECT count(*) FROM sync_runs"))
        sightings = conn.scalar(text("SELECT count(*) FROM job_posting_sources"))
        postings = conn.scalar(text("SELECT count(*) FROM job_postings"))
    assert sources == ["getonboard", "weworkremotely", "remotive", "linkedin"]
    # The posting stays, for whoever adapted a resume for it.
    assert (runs, sightings, postings) == (1, 0, 1)


def test_going_back_from_017_drops_what_the_company_boards_brought(
    empty_database: URL,
):
    alembic(empty_database, "upgrade", "head")
    with connect(empty_database) as conn:
        conn.execute(
            text(
                "INSERT INTO sync_runs (source_id, status) SELECT id, 'ok'"
                " FROM sources WHERE slug IN ('greenhouse', 'ashby', 'getonboard')"
            )
        )
        conn.commit()

    alembic(empty_database, "downgrade", "016")

    with connect(empty_database) as conn:
        slugs = set(conn.scalars(text("SELECT slug FROM sources")))
        runs = conn.scalar(text("SELECT count(*) FROM sync_runs"))
    assert slugs.isdisjoint({"greenhouse", "ashby"})
    assert runs == 1


def test_016_closes_what_only_we_work_remotely_listed(empty_database: URL):
    alembic(empty_database, "upgrade", "015")
    listed_by = {
        "Only there": ["weworkremotely"],
        "Twice there": ["weworkremotely", "weworkremotely"],
        "There, with a resume": ["weworkremotely"],
        "There and elsewhere": ["weworkremotely", "himalayas"],
        "Elsewhere": ["getonboard"],
        # The next sync closes it, and counts it.
        "Nowhere": [],
    }
    with connect(empty_database) as conn:
        for title, slugs in listed_by.items():
            posting = conn.scalar(
                text(
                    "INSERT INTO job_postings (canonical_key, company, title, url)"
                    " VALUES (:title, 'Acme', :title, 'https://a.example')"
                    " RETURNING id"
                ),
                {"title": title},
            )
            for index, slug in enumerate(slugs):
                conn.execute(
                    text(
                        "INSERT INTO job_posting_sources (job_posting_id, source_id,"
                        " external_id, url, payload_json, content_hash)"
                        " SELECT :posting, id, :external_id, 'https://a.example',"
                        " '{}', 'a' FROM sources WHERE slug = :slug"
                    ),
                    {
                        "posting": posting,
                        "external_id": f"{title} {index}",
                        "slug": slug,
                    },
                )
        conn.execute(
            text(
                "INSERT INTO resume_versions (job_posting_id, language, content_json,"
                " facts_json) SELECT id, 'en', '{}', '{}' FROM job_postings"
                " WHERE title = 'There, with a resume'"
            )
        )
        conn.commit()

    alembic(empty_database, "upgrade", "016")

    with connect(empty_database) as conn:
        closed = conn.scalars(
            text(
                "SELECT title FROM job_postings"
                " WHERE NOT is_open AND closed_at IS NOT NULL ORDER BY id"
            )
        ).all()
        resumes = conn.scalar(text("SELECT count(*) FROM resume_versions"))
        sightings = conn.scalar(text("SELECT count(*) FROM job_posting_sources"))
    assert closed == ["Only there", "Twice there"]
    assert (resumes, sightings) == (1, 7)


def test_seed_has_the_five_sources_and_the_default_profile(empty_database: URL):
    alembic(empty_database, "upgrade", "head")

    with connect(empty_database) as conn:
        sources = conn.execute(
            text("SELECT slug, name, enabled, priority FROM sources ORDER BY priority")
        ).all()
        default_profiles = conn.execute(
            text(
                "SELECT name, include_keywords, exclude_keywords, exclude_seniority,"
                " seniority_levels, languages, max_age_days, source_slugs, country,"
                " regions"
                " FROM search_profiles WHERE is_default"
            )
        ).all()

    assert sources == [
        ("getonboard", "Get on Board", True, 0),
        # Seeded enabled by 001, turned off by 003: evaluated and left out of
        # v1 (IMPLEMENTATION.md §1).
        ("remotive", "Remotive", False, 2),
        # Disabled since 009 added it: the user sends its postings by hand.
        ("linkedin", "LinkedIn", False, 3),
        ("himalayas", "Himalayas", True, 4),
        ("weworkremotely", "We Work Remotely", False, 5),
        ("greenhouse", "Greenhouse", True, 6),
        ("ashby", "Ashby", True, 7),
    ]
    # Neutral since 004 (IMPLEMENTATION.md §6): whoever clones the repo sees
    # every open posting until they write their own filters.
    assert default_profiles == [
        ("All postings", [], [], [], [], None, 60, None, None, [])
    ]


# The sync finds each source's row by its slug. A source in code that the seed
# lacks or has turned off would never sync, so each one turned off is named here;
# one enabled in the seed with no adapter would never sync either.
def test_sources_in_code_are_the_enabled_ones_but_we_work_remotely(empty_database: URL):
    alembic(empty_database, "upgrade", "head")

    with connect(empty_database) as conn:
        enabled = set(conn.scalars(text("SELECT slug FROM sources WHERE enabled")))

    in_code = {source.slug for source in sources_for(None)}
    assert in_code == enabled | {"weworkremotely"}
    assert "weworkremotely" not in enabled


def test_migrations_and_models_define_the_same_constraints_and_indexes(
    empty_database: URL, models_database: URL
):
    # alembic check does not compare a check constraint's condition nor a
    # partial index's WHERE; comparing Postgres's own definitions does.
    alembic(empty_database, "upgrade", "head")

    migrated = definitions(empty_database)

    assert migrated, "no constraints or indexes found: wrong database?"
    assert migrated == definitions(models_database)
