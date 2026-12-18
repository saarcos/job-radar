"""A resume adapted to a posting: what a model answers, and what gets printed.

The model never writes the resume. It chooses, reorders, rewrites and
translates, and adapt() puts that over the facts.
"""

from collections.abc import Iterable
from dataclasses import replace

from pydantic import BaseModel

from jobradar.domain.facts import (
    Bullet,
    Education,
    Experience,
    FactsBundle,
    Profile,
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
    ones first. What printed() leaves out is not printed.

    Args:
        language: The language of the resume. Translations are applied only if
            it is not the language of the facts.

    Raises:
        ValueError: There is no profile.
    """
    chosen = printed(facts, adapted, language)
    profile = _profile(facts)
    translations = {t.original: t.translation for t in chosen.translations}

    def translated(text: str) -> str:
        return translations.get(text, text)

    def optional(text: str | None) -> str | None:
        return None if text is None else translated(text)

    bullets = {entry.id: entry.bullets for entry in chosen.experiences}
    experiences: tuple[Experience, ...] = tuple(
        replace(
            job,
            role=translated(job.role),
            location=optional(job.location),
            bullets=_bullets("exp", job, bullets[job.id]),
        )
        for job in facts.experiences
    )

    stored = {project.id: project for project in facts.projects}
    projects: tuple[Project, ...] = tuple(
        replace(
            stored[entry.id],
            name=translated(stored[entry.id].name),
            kind=optional(stored[entry.id].kind),
            bullets=_bullets("proj", stored[entry.id], entry.bullets),
        )
        for entry in chosen.projects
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
        for skill in _highlighted_first(facts.skills, chosen.skills_highlighted)
    )
    return replace(
        facts,
        profile=replace(
            profile,
            headline=chosen.headline,
            summary=chosen.summary or None,
            location=translated(profile.location),
        ),
        experiences=experiences,
        projects=projects,
        education=education,
        skills=skills,
    )


def printed(
    facts: FactsBundle, adapted: AdaptedResume, language: Language
) -> AdaptedResume:
    """The part of the answer that adapt() prints.

    Every job, in the order of the facts, with the bullets chosen for it that
    are its own, once each; of a job listed twice, the first entry. The chosen
    projects that exist, once each, and of each its own bullets. The
    highlighted skills that exist, once each. The translations, only into
    another language than the facts', and only of texts adapt() translates; of
    a text translated twice, the last one.

    Raises:
        ValueError: There is no profile.
    """
    profile = _profile(facts)
    first: dict[int, list[AdaptedBullet]] = {}
    for entry in adapted.experiences:
        first.setdefault(entry.id, entry.bullets)
    experiences = [
        AdaptedEntry(id=job.id, bullets=_own("exp", job, first.get(job.id, [])))
        for job in facts.experiences
    ]

    stored = {project.id: project for project in facts.projects}
    projects: list[AdaptedEntry] = []
    for entry in adapted.projects:
        # pop: a project listed twice is printed once.
        project = stored.pop(entry.id, None)
        if project is not None:
            projects.append(
                AdaptedEntry(
                    id=project.id, bullets=_own("proj", project, entry.bullets)
                )
            )

    skills = {skill.id for skill in facts.skills}
    highlighted = [
        skill_id
        for skill_id in dict.fromkeys(adapted.skills_highlighted)
        if skill_id in skills
    ]

    translations: list[Translation] = []
    if language != profile.facts_language:
        texts = set(translatable(facts))
        latest = {
            t.original: t.translation
            for t in adapted.translations
            if t.original in texts
        }
        translations = [
            Translation(original=original, translation=translation)
            for original, translation in latest.items()
        ]

    return AdaptedResume(
        headline=adapted.headline,
        summary=adapted.summary,
        experiences=experiences,
        projects=projects,
        skills_highlighted=highlighted,
        translations=translations,
    )


def translatable(facts: FactsBundle) -> list[str]:
    """The texts of the facts adapt() translates: the rest are printed as they are.

    Raises:
        ValueError: There is no profile.
    """
    texts = [_profile(facts).location]
    for job in facts.experiences:
        texts += [job.role, job.location or ""]
    for project in facts.projects:
        texts += [project.name, project.kind or ""]
    for degree in facts.education:
        texts += [degree.degree, degree.location or ""]
    for skill in facts.skills:
        texts += [skill.category, skill.name]
    return texts


def _profile(facts: FactsBundle) -> Profile:
    if facts.profile is None:
        raise ValueError("a resume needs a profile")
    return facts.profile


def _own(
    prefix: str, entry: Experience | Project, chosen: Iterable[AdaptedBullet]
) -> list[AdaptedBullet]:
    """The chosen bullets that are bullets of this entry, once each."""
    pending = {f"{prefix}:{bullet.id}" for bullet in entry.bullets}
    own: list[AdaptedBullet] = []
    for bullet in chosen:
        if bullet.source_id in pending:
            pending.remove(bullet.source_id)
            own.append(bullet)
    return own


def _bullets(
    prefix: str, entry: Experience | Project, chosen: Iterable[AdaptedBullet]
) -> tuple[Bullet, ...]:
    """Bullets of this entry, already chosen by printed(), with the new text."""
    ids = {f"{prefix}:{bullet.id}": bullet.id for bullet in entry.bullets}
    return tuple(Bullet(ids[bullet.source_id], bullet.text) for bullet in chosen)


def _highlighted_first(
    skills: Iterable[Skill], highlighted: Iterable[int]
) -> list[Skill]:
    rest = {skill.id: skill for skill in skills}
    first = [rest.pop(skill_id) for skill_id in highlighted]
    return first + list(rest.values())
