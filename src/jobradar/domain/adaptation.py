"""A resume adapted to a posting: what a model answers, and what gets printed.

The model never writes the resume. It chooses, reorders, rewrites and
translates, and adapt() puts that over the facts.
"""

from collections.abc import Iterable
from dataclasses import replace
from typing import Annotated

from pydantic import BaseModel, StringConstraints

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
    # Why the candidate wants this job, for the form that asks it. '' for none.
    # The last one, so that the resume is written before it.
    interest: Annotated[str, StringConstraints(strip_whitespace=True)]


def adapt(
    facts: FactsBundle, adapted: AdaptedResume, language: Language
) -> FactsBundle:
    """The facts as the adapted resume prints them.

    Jobs and projects are only the chosen ones, in their order and with the
    bullets chosen for them. Skills are all printed, the highlighted ones first.
    What printed() leaves out is not printed, and neither is the interest.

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

    jobs = {job.id: job for job in facts.experiences}
    experiences: tuple[Experience, ...] = tuple(
        replace(
            jobs[entry.id],
            role=translated(jobs[entry.id].role),
            location=optional(jobs[entry.id].location),
            bullets=_bullets("exp", jobs[entry.id], entry.bullets),
        )
        for entry in chosen.experiences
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


def with_jobs(
    facts: FactsBundle, adapted: AdaptedResume, ids: Iterable[int]
) -> AdaptedResume:
    """A model's answer with these jobs, in this order.

    Which jobs a resume has is not for the model to say: it only chooses their
    bullets. A job it forgot is added with none, and any other of the facts is
    left out. What the facts lack stays, at the end, for the validator to tell.

    Args:
        ids: Of jobs of the facts, once each.
    """
    place = {job_id: index for index, job_id in enumerate(ids)}
    left_out = {job.id for job in facts.experiences} - place.keys()
    answered = {entry.id for entry in adapted.experiences}
    entries = [entry for entry in adapted.experiences if entry.id not in left_out]
    entries += [AdaptedEntry(id=i, bullets=[]) for i in place if i not in answered]
    # Of a job listed twice the first entry is still the first: sorted() is stable.
    entries = sorted(entries, key=lambda entry: place.get(entry.id, len(place)))
    return adapted.model_copy(update={"experiences": entries})


def printed(
    facts: FactsBundle, adapted: AdaptedResume, language: Language
) -> AdaptedResume:
    """The part of an adapted resume that adapt() prints, and its interest.

    The jobs and the projects listed that exist, in that order, and of each its
    own bullets, once each; of one listed twice, the first entry. The
    highlighted skills that exist, once each. The translations, only into
    another language than the facts', and only of texts adapt() translates; of
    a text translated twice, the last one.

    Raises:
        ValueError: There is no profile.
    """
    profile = _profile(facts)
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
        experiences=_existing("exp", facts.experiences, adapted.experiences),
        projects=_existing("proj", facts.projects, adapted.projects),
        skills_highlighted=highlighted,
        translations=translations,
        interest=adapted.interest,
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


def _existing(
    prefix: str,
    stored: Iterable[Experience] | Iterable[Project],
    chosen: Iterable[AdaptedEntry],
) -> list[AdaptedEntry]:
    """The chosen entries that are in the facts, once each, with their own bullets."""
    pending = {entry.id: entry for entry in stored}
    existing: list[AdaptedEntry] = []
    for entry in chosen:
        # pop: one listed twice is printed once.
        own = pending.pop(entry.id, None)
        if own is not None:
            bullets = _own(prefix, own, entry.bullets)
            existing.append(AdaptedEntry(id=entry.id, bullets=bullets))
    return existing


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
