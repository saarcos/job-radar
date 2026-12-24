"""Search profiles: there is always exactly one default.

It is the one the posting list uses when none is chosen, so it can be changed
but not removed.
"""

from collections.abc import Mapping
from contextlib import AbstractContextManager
from typing import Any

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SearchProfileRow
from jobradar.adapters.persistence.repositories.search_profiles import (
    all_profiles,
    default_profile,
    get_profile,
    unknown_sources,
    unset_default,
)
from jobradar.application.errors import (
    ConflictError,
    InvalidProfileError,
    NotFoundError,
)
from jobradar.application.taken import conflict_if_taken


def list_profiles(session: Session) -> list[SearchProfileRow]:
    return all_profiles(session)


def find_profile(session: Session, profile_id: int) -> SearchProfileRow:
    """The profile with this id.

    Raises:
        NotFoundError: There is none.
    """
    row = get_profile(session, profile_id)
    if row is None:
        raise NotFoundError(f"search profile {profile_id} not found")
    return row


def find_default_profile(session: Session) -> SearchProfileRow:
    """The profile used when none is chosen.

    Raises:
        NotFoundError: There is none: someone removed it outside the API.
    """
    row = default_profile(session)
    if row is None:
        raise NotFoundError("no default search profile")
    return row


def chosen_profile(session: Session, profile_id: int | None) -> SearchProfileRow:
    """The profile with this id, or the default one if None.

    Raises:
        NotFoundError: There is no such profile, or no default one.
    """
    if profile_id is None:
        return find_default_profile(session)
    return find_profile(session, profile_id)


def create_profile(session: Session, values: Mapping[str, Any]) -> SearchProfileRow:
    """Store a new profile, and commit.

    Args:
        values: Every column but the id. With is_default, the current default
            stops being it.

    Raises:
        InvalidProfileError: source_slugs names a source that does not exist.
        ConflictError: Another default was stored at the same time.
    """
    _check_sources(session, values)
    row = SearchProfileRow(**values)
    with _one_default():
        if values["is_default"]:
            unset_default(session)
        session.add(row)
        session.commit()
    return row


def replace_profile(
    session: Session, profile_id: int, values: Mapping[str, Any]
) -> SearchProfileRow:
    """Overwrite every column of a profile, and commit.

    Args:
        values: As in create_profile.

    Raises:
        NotFoundError: There is no such profile.
        ConflictError: It is the default, and values would leave none; or
            another default was stored at the same time.
        InvalidProfileError: source_slugs names a source that does not exist.
    """
    row = find_profile(session, profile_id)
    _check_sources(session, values)
    if row.is_default and not values["is_default"]:
        raise ConflictError(_keep_one_default("unset"))
    with _one_default():
        if values["is_default"] and not row.is_default:
            unset_default(session)
        for column, value in values.items():
            setattr(row, column, value)
        session.commit()
    return row


def delete_profile(session: Session, profile_id: int) -> None:
    """Delete a profile, and commit.

    Raises:
        NotFoundError: There is no such profile.
        ConflictError: It is the default.
    """
    row = find_profile(session, profile_id)
    if row.is_default:
        raise ConflictError(_keep_one_default("deleted"))
    session.delete(row)
    session.commit()


def _one_default() -> AbstractContextManager[None]:
    return conflict_if_taken(
        "ix_search_profiles_is_default",
        "another default search profile was just saved; try again",
    )


def _keep_one_default(action: str) -> str:
    return (
        f"the default search profile cannot be {action};"
        " make another one the default first"
    )


# A misspelled source would leave the list empty without saying why.
def _check_sources(session: Session, values: Mapping[str, Any]) -> None:
    unknown = unknown_sources(session, values["source_slugs"] or ())
    if unknown:
        raise InvalidProfileError(f"unknown source_slugs: {', '.join(unknown)}")
