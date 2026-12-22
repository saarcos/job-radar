"""Helpers for the throwaway databases the integration tests run against.

Plain functions, imported by the test modules and by conftest.py, which only
holds fixtures: pytest loads a conftest.py by itself and it is not meant to be
imported.
"""

import os
import subprocess
import sys
import time
from collections.abc import Callable, Iterator
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from typing import Any

from sqlalchemy import URL, Connection, Engine, create_engine, text
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool

from jobradar.adapters.persistence.db import CONNECT_TIMEOUT_SECONDS

# Where alembic.ini and .env are, whatever directory pytest runs from.
PROJECT_ROOT = Path(__file__).resolve().parents[2]


def engine_for(url: URL, **kwargs: Any) -> Engine:
    return create_engine(
        url,
        poolclass=NullPool,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS},
        **kwargs,
    )


def recreate_database(url: URL) -> None:
    """Drop the database that url names, if it exists, and create it empty."""
    # CREATE and DROP DATABASE cannot run inside a transaction, and need a
    # connection to another database: postgres always exists.
    server = engine_for(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    try:
        with server.connect() as conn:
            # FORCE closes connections left open by an interrupted run.
            conn.execute(text(f'DROP DATABASE IF EXISTS "{url.database}" WITH (FORCE)'))
            conn.execute(text(f'CREATE DATABASE "{url.database}"'))
    finally:
        server.dispose()


@contextmanager
def connect(url: URL) -> Iterator[Connection]:
    engine = engine_for(url)
    try:
        with engine.connect() as conn:
            yield conn
    finally:
        engine.dispose()


def alembic(url: URL, *args: str) -> str:
    """Run the alembic CLI against url and return its log."""
    result = subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=PROJECT_ROOT,
        # A real environment variable wins over .env in jobradar.config.
        # render_as_string: str(url) would replace the password with ***.
        env={**os.environ, "DATABASE_URL": url.render_as_string(hide_password=False)},
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stderr
    # alembic.ini sends Alembic's log to stderr.
    return result.stderr


def meet[T](session: Session, send: Callable[[], T]) -> T:
    """Have a request meet what the session has written and not committed.

    As two requests sent at once: the second one does not see what the first
    wrote, and Postgres makes it wait to know whether it stays. Only then the
    session commits.

    Args:
        send: Sends the request, which has to write the same as the session.

    Returns:
        What it was answered.
    """
    waits_for_us = text(
        "SELECT EXISTS (SELECT FROM pg_locks WHERE NOT granted"
        " AND pg_backend_pid() = ANY (pg_blocking_pids(pid)))"
    )
    with ThreadPoolExecutor(max_workers=1) as pool:
        answer = pool.submit(send)
        try:
            deadline = time.monotonic() + 10
            while not session.scalar(waits_for_us):
                assert not answer.done(), "the request did not wait for the session"
                assert time.monotonic() < deadline, "the request never got there"
                time.sleep(0.01)
        finally:
            session.commit()
        return answer.result()
