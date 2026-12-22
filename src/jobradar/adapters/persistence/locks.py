"""Locks that Postgres keeps for the app, over things that are not rows."""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy import func, select
from sqlalchemy.orm import Session


@contextmanager
def try_lock(session: Session, *key: int) -> Iterator[bool]:
    """Hold the lock with this key; yield False, without waiting, if it was taken.

    On a connection of its own, not the session's: whoever holds it commits
    several times, and each commit returns the session's connection to the pool,
    where anyone could get it with the lock still on it.

    With no transaction open: what is done under it, such as asking a model, can
    take a minute. The lock belongs to the connection, so Postgres frees it if
    the process dies.

    Args:
        key: One number, or two: what kind of thing is locked, and which one.
    """
    with session.get_bind().engine.connect() as pooled:
        connection = pooled.execution_options(isolation_level="AUTOCOMMIT")
        taken = bool(connection.scalar(select(func.pg_try_advisory_lock(*key))))
        try:
            yield taken
        finally:
            if taken:
                connection.execute(select(func.pg_advisory_unlock(*key)))
