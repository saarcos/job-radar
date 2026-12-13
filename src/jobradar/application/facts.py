"""The user's facts: what a resume is made of.

Each thing the user edits as one is saved as one, so a save that fails leaves
nothing half written.
"""

from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    CertificationRow,
    EducationRow,
    ExperienceBulletRow,
    ExperienceRow,
    ProjectBulletRow,
    ProjectRow,
)
from jobradar.adapters.persistence.repositories.facts import (
    ItemRow,
    items_by_id,
    load_facts,
    next_place,
    replace_skills,
    store_profile,
    to_certification,
    to_education,
    to_experience,
    to_project,
)
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.domain.facts import FactsBundle, Profile, Skill


@dataclass(frozen=True)
class Section[Row: ItemRow, Fact]:
    """A list of the resume whose items are added, edited and moved one by one.

    Attributes:
        item: What one of its items is called in an error.
        table: Where they are stored.
        to_fact: Turns a stored item into what the domain knows.
        bullets: Where the bullets of its items are stored; None if they have
            none.
    """

    item: str
    table: type[Row]
    to_fact: Callable[[Row], Fact]
    bullets: type[ExperienceBulletRow] | type[ProjectBulletRow] | None = None


EXPERIENCES = Section("experience", ExperienceRow, to_experience, ExperienceBulletRow)
PROJECTS = Section("project", ProjectRow, to_project, ProjectBulletRow)
EDUCATION = Section("education", EducationRow, to_education)
CERTIFICATIONS = Section("certification", CertificationRow, to_certification)


def get_facts(session: Session) -> FactsBundle:
    return load_facts(session)


def save_profile(session: Session, values: Mapping[str, Any]) -> Profile:
    """Create the profile or replace it whole, and commit.

    Args:
        values: Every field of the profile.
    """
    profile = store_profile(session, values)
    session.commit()
    return profile


def save_skills(
    session: Session, skills: Iterable[Mapping[str, Any]]
) -> tuple[Skill, ...]:
    """Replace every skill with these, in this order, and commit.

    Together and not one by one: renaming a category changes all its skills.

    Args:
        skills: The category and the name of each one.
    """
    stored = replace_skills(session, skills)
    session.commit()
    return stored


def add_item[Row: ItemRow, Fact](
    session: Session, section: Section[Row, Fact], values: Mapping[str, Any]
) -> Fact:
    """Store a new item after every other one of its section, and commit.

    Args:
        values: Every field of the item, with its bullets as texts.
    """
    row = section.table(sort_order=next_place(session, section.table))
    _write(section, row, values)
    session.add(row)
    return _commit(session, section, row)


def replace_item[Row: ItemRow, Fact](
    session: Session,
    section: Section[Row, Fact],
    item_id: int,
    values: Mapping[str, Any],
) -> Fact:
    """Overwrite an item and its bullets, but not its place, and commit.

    Args:
        values: As in add_item.

    Raises:
        NotFoundError: The section has no such item.
    """
    row = _find(session, section, item_id)
    _write(section, row, values)
    return _commit(session, section, row)


def delete_item[Row: ItemRow, Fact](
    session: Session, section: Section[Row, Fact], item_id: int
) -> None:
    """Delete an item with its bullets, and commit.

    Raises:
        NotFoundError: The section has no such item.
    """
    session.delete(_find(session, section, item_id))
    session.commit()


def reorder[Row: ItemRow, Fact](
    session: Session, section: Section[Row, Fact], ids: Sequence[int]
) -> None:
    """Put the items of a section in this order, and commit.

    Args:
        ids: Every item of the section, once.

    Raises:
        ConflictError: ids are not exactly the stored items: whoever sent them
            had read an older list.
    """
    rows = items_by_id(session, section.table)
    if sorted(ids) != sorted(rows):
        raise ConflictError(
            "the list has changed since it was read; reload it and try again"
        )
    for place, item_id in enumerate(ids):
        rows[item_id].sort_order = place
    session.commit()


def _find[Row: ItemRow, Fact](
    session: Session, section: Section[Row, Fact], item_id: int
) -> Row:
    row = session.get(section.table, item_id)
    if row is None:
        raise NotFoundError(f"{section.item} {item_id} not found")
    return row


def _write[Row: ItemRow, Fact](
    section: Section[Row, Fact], row: Row, values: Mapping[str, Any]
) -> None:
    for field, value in values.items():
        if field == "bullets" and section.bullets is not None:
            value = [
                section.bullets(text=text, sort_order=place)
                for place, text in enumerate(value)
            ]
        setattr(row, field, value)


# The flush gives the new rows their ids. Reading them after the commit would
# query again every row it expired.
def _commit[Row: ItemRow, Fact](
    session: Session, section: Section[Row, Fact], row: Row
) -> Fact:
    session.flush()
    fact = section.to_fact(row)
    session.commit()
    return fact
