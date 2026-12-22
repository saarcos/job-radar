"""When two requests store at once what there can only be one of."""

from collections.abc import Iterator
from contextlib import contextmanager

from sqlalchemy.exc import IntegrityError

from jobradar.adapters.persistence.db import is_duplicate
from jobradar.application.errors import ConflictError


@contextmanager
def conflict_if_taken(constraint: str, message: str) -> Iterator[None]:
    """Turn what a unique constraint refuses into a ConflictError.

    Looking first is not enough: two requests at once both find nothing, and
    Postgres refuses the second one. Whatever else it refuses is a bug, and goes
    on as it is. The session is of no more use until it is rolled back.

    Args:
        constraint: Its name in the database.
        message: What the user is told.
    """
    try:
        yield
    except IntegrityError as error:
        if is_duplicate(error, constraint):
            raise ConflictError(message) from None
        raise
