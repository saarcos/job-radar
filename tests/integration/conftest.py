import re
from collections.abc import Iterator

import pytest
from fastapi.testclient import TestClient
from pydantic import PostgresDsn
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import URL, Engine, create_engine, make_url, text
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.db import CONNECT_TIMEOUT_SECONDS, get_session
from jobradar.api.dependencies import (
    import_model,
    job_sources,
    resume_model,
    summary_model,
)
from jobradar.api.main import app
from tests.fakes import FakeLLMClient
from tests.integration.database import (
    PROJECT_ROOT,
    alembic,
    recreate_database,
)


class IntegrationSettings(BaseSettings):
    # Read like the app's settings: real environment variables, then .env.
    model_config = SettingsConfigDict(env_file=PROJECT_ROOT / ".env", extra="ignore")

    test_database_url: PostgresDsn


@pytest.fixture(scope="session")
def test_database_url() -> URL:
    url = make_url(str(IntegrationSettings().test_database_url))
    # The fixtures DROP this database and others named after it, so refuse
    # anything that is not plainly a throwaway one, such as the app's own URL
    # pasted by mistake. The pattern also makes the name safe to put in
    # DROP/CREATE DATABASE, which take no bind parameters.
    if not re.fullmatch(r"[a-z0-9_]+_test", url.database or ""):
        pytest.fail(
            "TEST_DATABASE_URL must name a database ending in _test "
            f"(lowercase letters, digits and _), got {url.database!r}",
            pytrace=False,
        )
    return url


@pytest.fixture(scope="session")
def sync_engine(test_database_url: URL) -> Iterator[Engine]:
    """A migrated database of its own, built once per test session.

    Not TEST_DATABASE_URL itself: the migration tests drop and recreate that
    one in every test.
    """
    name = test_database_url.database or ""
    url = test_database_url.set(database=name.removesuffix("_test") + "_sync_test")
    recreate_database(url)
    alembic(url, "upgrade", "head")
    # With a pool, like the app and unlike engine_for(): nothing drops this
    # database while the tests run, and a new connection per transaction piles
    # up closed ports on Windows until one fails with "Address already in use".
    engine = create_engine(
        url, connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS}
    )
    yield engine
    engine.dispose()


@pytest.fixture
def session(sync_engine: Engine) -> Iterator[Session]:
    """A session on the sync database, as the migrations leave it: no postings,
    runs nor facts, and only the seeded search profile.

    Emptied with TRUNCATE, not by rolling back a transaction around the test:
    inside one transaction now() never moves, and the sync relies on each of
    its transactions getting a later now() than the one before.
    """
    with sync_engine.begin() as conn:
        conn.execute(
            text(
                "TRUNCATE job_postings, job_posting_sources, sync_runs, applications,"
                " application_status_changes, resume_versions, search_profiles,"
                " profile, experiences, experience_bullets, projects,"
                " project_bullets, education, skills, certifications, llm_calls,"
                " posting_summaries"
                " RESTART IDENTITY"
            )
        )
        # What migrations 001 and 004 seed.
        conn.execute(
            text(
                "INSERT INTO search_profiles (name, include_keywords,"
                " exclude_keywords, exclude_seniority, is_default)"
                " VALUES ('All postings', '{}', '{}', '{}', true)"
            )
        )
    with Session(sync_engine) as session:
        yield session


@pytest.fixture
def client(sync_engine: Engine, session: Session) -> Iterator[TestClient]:
    """The API on the sync database, emptied by the session fixture.

    Each request gets its own session, as in production: a test sees only what
    a request committed, and a request only what the test committed. There are
    no sources unless the test overrides job_sources, so a sync never reaches
    the real ones. Likewise, the model is a fake: .env may hold a real key.
    """

    def get_test_session() -> Iterator[Session]:
        with Session(sync_engine) as request_session:
            yield request_session

    app.dependency_overrides[get_session] = get_test_session
    app.dependency_overrides[job_sources] = lambda: ()
    app.dependency_overrides[resume_model] = FakeLLMClient
    app.dependency_overrides[import_model] = FakeLLMClient
    app.dependency_overrides[summary_model] = FakeLLMClient
    yield TestClient(app)
    app.dependency_overrides.clear()
