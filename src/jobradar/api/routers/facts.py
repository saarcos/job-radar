"""The user's facts.

These routes answer with the classes of domain/facts.py, with no copy of them in
schemas.py: the facts as the API shows them are the facts as they are.
"""

from fastapi import APIRouter

from jobradar.api.dependencies import DbSession
from jobradar.api.schemas import ProfileIn, SkillIn
from jobradar.application.facts import get_facts, save_profile, save_skills
from jobradar.domain.facts import FactsBundle, Profile, Skill

router = APIRouter(tags=["facts"])


@router.get("/facts")
def read_facts(session: DbSession) -> FactsBundle:
    """Everything the user has written about themselves, in resume order.

    `profile` is null until it is saved for the first time.
    """
    return get_facts(session)


@router.put("/profile")
def put_profile(session: DbSession, body: ProfileIn) -> Profile:
    """Create the profile, or replace it whole."""
    return save_profile(session, body.model_dump())


@router.put("/skills")
def put_skills(session: DbSession, body: list[SkillIn]) -> tuple[Skill, ...]:
    """Replace every skill with these, in this order."""
    return save_skills(session, [skill.model_dump() for skill in body])
