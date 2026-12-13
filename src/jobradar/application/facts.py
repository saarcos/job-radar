"""The user's facts: what a resume is made of.

Each thing the user edits as one is saved as one, so a save that fails leaves
nothing half written.
"""

from collections.abc import Iterable, Mapping
from typing import Any

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.facts import (
    load_facts,
    replace_skills,
    store_profile,
)
from jobradar.domain.facts import FactsBundle, Profile, Skill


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
