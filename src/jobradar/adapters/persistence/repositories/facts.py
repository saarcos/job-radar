from collections.abc import Iterable, Mapping
from typing import Any

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, selectinload

from jobradar.adapters.persistence.models import (
    CertificationRow,
    EducationRow,
    ExperienceBulletRow,
    ExperienceRow,
    ProfileRow,
    ProjectBulletRow,
    ProjectRow,
    SkillRow,
)
from jobradar.domain.facts import (
    Bullet,
    Certification,
    Education,
    Experience,
    FactsBundle,
    Link,
    Profile,
    Project,
    Skill,
)

# A row with a place in the resume, which the user adds, edits and moves alone.
ItemRow = ExperienceRow | ProjectRow | EducationRow | CertificationRow

# profile has a single row, and a CHECK that its id is this one.
_PROFILE_ID = 1


def load_facts(session: Session) -> FactsBundle:
    """Every fact, each list in the order of the resume."""
    # selectinload: the bullets of every job in one query, not one per job.
    experiences = session.scalars(
        select(ExperienceRow)
        .options(selectinload(ExperienceRow.bullets))
        .order_by(ExperienceRow.sort_order, ExperienceRow.id)
    )
    projects = session.scalars(
        select(ProjectRow)
        .options(selectinload(ProjectRow.bullets))
        .order_by(ProjectRow.sort_order, ProjectRow.id)
    )
    education = session.scalars(
        select(EducationRow).order_by(EducationRow.sort_order, EducationRow.id)
    )
    certifications = session.scalars(
        select(CertificationRow).order_by(
            CertificationRow.sort_order, CertificationRow.id
        )
    )
    return FactsBundle(
        profile=load_profile(session),
        experiences=tuple(to_experience(row) for row in experiences),
        projects=tuple(to_project(row) for row in projects),
        education=tuple(to_education(row) for row in education),
        skills=load_skills(session),
        certifications=tuple(to_certification(row) for row in certifications),
    )


def load_profile(session: Session) -> Profile | None:
    row = session.get(ProfileRow, _PROFILE_ID)
    return None if row is None else to_profile(row)


def store_profile(session: Session, values: Mapping[str, Any]) -> Profile:
    """Insert the profile, or overwrite it if there is one.

    Args:
        values: Every column but the id.
    """
    row = session.merge(ProfileRow(id=_PROFILE_ID, **values))
    session.flush()
    return to_profile(row)


def load_skills(session: Session) -> tuple[Skill, ...]:
    rows = session.scalars(select(SkillRow).order_by(SkillRow.sort_order, SkillRow.id))
    return tuple(to_skill(row) for row in rows)


def replace_skills(
    session: Session, skills: Iterable[Mapping[str, Any]]
) -> tuple[Skill, ...]:
    """Delete every skill and insert these, in this order.

    Args:
        skills: The category and the name of each one.
    """
    session.execute(delete(SkillRow))
    rows = [SkillRow(**skill, sort_order=place) for place, skill in enumerate(skills)]
    session.add_all(rows)
    session.flush()
    return tuple(to_skill(row) for row in rows)


def next_place[Row: ItemRow](session: Session, table: type[Row]) -> int:
    """The sort_order that puts a new row after every other one."""
    last = session.scalar(select(func.max(table.sort_order)))
    return 0 if last is None else last + 1


def items_by_id[Row: ItemRow](session: Session, table: type[Row]) -> dict[int, Row]:
    return {row.id: row for row in session.scalars(select(table))}


def to_profile(row: ProfileRow) -> Profile:
    return Profile(
        full_name=row.full_name,
        headline=row.headline,
        location=row.location,
        email=row.email,
        phone=row.phone,
        links=tuple(Link(label=link["label"], url=link["url"]) for link in row.links),
        facts_language=row.facts_language,
        summary=row.summary,
    )


def to_experience(row: ExperienceRow) -> Experience:
    return Experience(
        id=row.id,
        role=row.role,
        company=row.company,
        location=row.location,
        start_date=row.start_date,
        end_date=row.end_date,
        stack=tuple(row.stack),
        bullets=_to_bullets(row.bullets),
    )


def to_project(row: ProjectRow) -> Project:
    return Project(
        id=row.id,
        name=row.name,
        kind=row.kind,
        repo_url=row.repo_url,
        live_url=row.live_url,
        stack=tuple(row.stack),
        bullets=_to_bullets(row.bullets),
    )


def to_education(row: EducationRow) -> Education:
    return Education(
        id=row.id,
        degree=row.degree,
        institution=row.institution,
        location=row.location,
        graduation_date=row.graduation_date,
    )


def to_skill(row: SkillRow) -> Skill:
    return Skill(id=row.id, category=row.category, name=row.name)


def to_certification(row: CertificationRow) -> Certification:
    return Certification(
        id=row.id,
        name=row.name,
        issuer=row.issuer,
        issued_date=row.issued_date,
        url=row.url,
    )


def _to_bullets(
    rows: Iterable[ExperienceBulletRow] | Iterable[ProjectBulletRow],
) -> tuple[Bullet, ...]:
    return tuple(Bullet(id=row.id, text=row.text) for row in rows)
