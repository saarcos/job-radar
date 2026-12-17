"""A resume adapted to a posting: what a model answers, and what gets printed.

The model never writes the resume. It chooses, reorders, rewrites and
translates, and adapt() puts that over the facts.
"""

from collections.abc import Iterable, Mapping
from dataclasses import replace

from pydantic import BaseModel

from jobradar.domain.facts import (
    Bullet,
    Education,
    Experience,
    FactsBundle,
    Project,
    Skill,
)
from jobradar.domain.language import Language


# No field of these has a default: see LLMClient.complete_structured.
class AdaptedBullet(BaseModel):
    """One bullet of the facts, rewritten."""

    source_id: str  # 'exp:12' | 'proj:3', the id of the bullet in the facts
    text: str


class AdaptedEntry(BaseModel):
    """A job or a project of the facts, with the bullets chosen for it."""

    id: int
    bullets: list[AdaptedBullet]


class Translation(BaseModel):
    """A text of the facts that is not rewritten: a role, a project's name...

    Proper names are left as they are, but which names are proper only the
    model can tell: 'Sistema de gestión de órdenes' is translated, 'JobRadar'
    is not.
    """

    original: str  # as written in the facts
    translation: str


class AdaptedResume(BaseModel):
    """What a model answers when it adapts the facts to a posting."""

    headline: str
    summary: str  # '' for none
    experiences: list[AdaptedEntry]
    projects: list[AdaptedEntry]
    skills_highlighted: list[int]  # ids of skills, the most relevant first
    translations: list[Translation]


def adapt(
    facts: FactsBundle, adapted: AdaptedResume, language: Language
) -> FactsBundle:
    """The facts as the adapted resume prints them.

    Every job stays, in the order of the facts, with the bullets chosen for it.
    Projects are only the chosen ones. Skills are all printed, the highlighted
    ones first. What the answer names and the facts lack is left out, and what
    it repeats is printed once.

    Args:
        language: The language of the resume. Translations are applied only if
            it is not the language of the facts.

    Raises:
        ValueError: There is no profile.
    """
    profile = facts.profile
    if profile is None:
        raise ValueError("a resume needs a profile")
    translations: Mapping[str, str] = {}
    if language != profile.facts_language:
        translations = {t.original: t.translation for t in adapted.translations}

    def translated(text: str) -> str:
        return translations.get(text, text)

    def optional(text: str | None) -> str | None:
        return None if text is None else translated(text)

    chosen: dict[int, list[AdaptedBullet]] = {}
    for entry in adapted.experiences:
        # setdefault: of a job listed twice, the first entry is printed.
        chosen.setdefault(entry.id, entry.bullets)
    experiences: tuple[Experience, ...] = tuple(
        replace(
            job,
            role=translated(job.role),
            location=optional(job.location),
            bullets=_bullets("exp", job.bullets, chosen.get(job.id, [])),
        )
        for job in facts.experiences
    )

    stored = {project.id: project for project in facts.projects}
    projects: list[Project] = []
    for entry in adapted.projects:
        # pop: a project listed twice is printed once.
        project = stored.pop(entry.id, None)
        if project is not None:
            projects.append(
                replace(
                    project,
                    name=translated(project.name),
                    kind=optional(project.kind),
                    bullets=_bullets("proj", project.bullets, entry.bullets),
                )
            )

    education: tuple[Education, ...] = tuple(
        replace(
            degree,
            degree=translated(degree.degree),
            location=optional(degree.location),
        )
        for degree in facts.education
    )
    skills: tuple[Skill, ...] = tuple(
        replace(
            skill,
            category=translated(skill.category),
            name=translated(skill.name),
        )
        for skill in _highlighted_first(facts.skills, adapted.skills_highlighted)
    )
    return replace(
        facts,
        profile=replace(
            profile,
            headline=adapted.headline,
            summary=adapted.summary or None,
            location=translated(profile.location),
        ),
        experiences=experiences,
        projects=tuple(projects),
        education=education,
        skills=skills,
    )


def _bullets(
    prefix: str, stored: Iterable[Bullet], chosen: Iterable[AdaptedBullet]
) -> tuple[Bullet, ...]:
    """The chosen bullets that are bullets of this entry, with the new text."""
    pending = {f"{prefix}:{bullet.id}": bullet.id for bullet in stored}
    return tuple(
        Bullet(pending.pop(bullet.source_id), bullet.text)
        for bullet in chosen
        if bullet.source_id in pending
    )


def _highlighted_first(
    skills: Iterable[Skill], highlighted: Iterable[int]
) -> list[Skill]:
    rest = {skill.id: skill for skill in skills}
    first = [rest.pop(skill_id) for skill_id in highlighted if skill_id in rest]
    return first + list(rest.values())
