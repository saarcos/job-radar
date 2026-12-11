"""Migrations, run against throwaway databases.

Alembic runs in a subprocess, like in the container and in the acceptance
criteria, pointed at TEST_DATABASE_URL. Every test drops and recreates that
database first, so each one starts from an empty database.
"""

import pytest
from sqlalchemy import URL, text

from jobradar.adapters.persistence.models import Base
from jobradar.adapters.sources import SOURCES
from tests.integration.database import alembic, connect, engine_for, recreate_database

POSTINGS_TABLES = {
    "sources",
    "sync_runs",
    "job_postings",
    "job_posting_sources",
    "search_profiles",
    "applications",
}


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
    assert tables(empty_database) == POSTINGS_TABLES | {"alembic_version"}

    alembic(empty_database, "downgrade", "base")
    assert tables(empty_database) == {"alembic_version"}

    alembic(empty_database, "upgrade", "head")
    assert tables(empty_database) == POSTINGS_TABLES | {"alembic_version"}


def test_upgrade_at_head_does_nothing(empty_database: URL):
    first = alembic(empty_database, "upgrade", "head")
    second = alembic(empty_database, "upgrade", "head")

    # The first assertion keeps the second one from passing just because the
    # log stopped showing upgrades.
    assert "Running upgrade" in first
    assert "Running upgrade" not in second
    with connect(empty_database) as conn:
        assert conn.scalar(text("SELECT count(*) FROM sources")) == 3
        assert conn.scalar(text("SELECT count(*) FROM search_profiles")) == 1


def test_seed_has_the_three_sources_and_the_default_profile(empty_database: URL):
    alembic(empty_database, "upgrade", "head")

    with connect(empty_database) as conn:
        sources = conn.execute(
            text("SELECT slug, name, enabled, priority FROM sources ORDER BY priority")
        ).all()
        default_profiles = conn.execute(
            text(
                "SELECT name, include_keywords, exclude_keywords, exclude_seniority,"
                " languages, max_age_days, source_slugs"
                " FROM search_profiles WHERE is_default"
            )
        ).all()

    assert sources == [
        ("getonboard", "Get on Board", True, 0),
        ("weworkremotely", "We Work Remotely", True, 1),
        # Seeded enabled by 001, turned off by 003: evaluated and left out of
        # v1 (IMPLEMENTATION.md §1).
        ("remotive", "Remotive", False, 2),
    ]
    # The default profile of IMPLEMENTATION.md §6.
    assert default_profiles == [
        (
            "Backend / Fullstack",
            [
                "python",
                "fastapi",
                "django",
                "flask",
                "backend",
                "node",
                "typescript",
                "react",
                "fullstack",
                "full-stack",
            ],
            [
                "sales",
                "marketing",
                "designer",
                "recruiter",
                "copywriter",
                "customer support",
                "data entry",
            ],
            [
                "staff",
                "principal",
                "director",
                "head of",
                "vp",
                "manager",
                "architect",
                "lead",
            ],
            None,
            30,
            None,
        )
    ]


# The sync finds each source's row by its slug. A source in code that the seed
# lacks or has turned off would never sync; one enabled in the seed with no
# adapter would never run successfully.
def test_sources_in_code_are_the_enabled_ones_in_the_seed(empty_database: URL):
    alembic(empty_database, "upgrade", "head")

    with connect(empty_database) as conn:
        enabled = set(conn.scalars(text("SELECT slug FROM sources WHERE enabled")))

    assert {source.slug for source in SOURCES} == enabled


def test_migrations_and_models_define_the_same_constraints_and_indexes(
    empty_database: URL, models_database: URL
):
    # alembic check does not compare a check constraint's condition nor a
    # partial index's WHERE; comparing Postgres's own definitions does.
    alembic(empty_database, "upgrade", "head")

    migrated = definitions(empty_database)

    assert migrated, "no constraints or indexes found: wrong database?"
    assert migrated == definitions(models_database)
