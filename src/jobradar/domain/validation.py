"""What an adapted resume says that its facts do not.

Deterministic, with no model: it reads the numbers, the named technologies and
the levels of each text the model wrote, and looks for them in the text it was
written from. Numbers and names of technologies read the same in both
languages, so a resume in English is checked against facts in Spanish.

Blocking is what would print something the facts do not say. A warning is
what is worth a look: what adapt() leaves out, or a claim the facts do not
make in that place.
"""

import re
from collections.abc import Iterable, Sequence
from dataclasses import dataclass, replace
from typing import Literal, get_args

from jobradar.domain.adaptation import (
    AdaptedBullet,
    AdaptedEntry,
    AdaptedResume,
    translatable,
)
from jobradar.domain.facts import (
    Experience,
    FactsBundle,
    Profile,
    Project,
    stacks,
    texts_of,
)
from jobradar.domain.language import Language
from jobradar.domain.numbers import numbers_in
from jobradar.domain.tech_vocabulary import TechVocabulary

Severity = Literal["blocking", "warning"]


@dataclass(frozen=True)
class Issue:
    """One thing the validator found.

    Attributes:
        severity: 'blocking' if the resume would print what the facts do not
            say, 'warning' if it is worth a look.
        code: What kind of issue it is ('invented_number').
        field: Where: 'headline', 'summary', 'interest', the source_id of a
            bullet as the model wrote it ('exp:12'), 'experience:3',
            'project:2', 'skill:7' or 'translation:' and the original.
        message: What is wrong, for the user.
        found: The number, the technology or the level it is about, as the
            message names it. None if it is about none, or if the report is
            from before this was kept.
        elsewhere: Whether the facts do say what was found, but of something
            else: another bullet, or the skills.
    """

    severity: Severity
    code: str
    field: str
    message: str
    # With defaults: the reports stored before them have neither.
    found: str | None = None
    elsewhere: bool = False


@dataclass(frozen=True)
class ValidationReport:
    """Everything the validator found in a resume, in the order of the resume."""

    issues: tuple[Issue, ...]

    @property
    def ok(self) -> bool:
        """Nothing blocking."""
        return not any(issue.severity == "blocking" for issue in self.issues)


@dataclass(frozen=True)
class _Kind:
    """Jobs or projects: how their bullets and fields are named."""

    prefix: str  # of a bullet's source_id
    noun: str  # in messages
    field: str  # of Issue


_JOB = _Kind("exp", "job", "experience")
_PROJECT = _Kind("proj", "project", "project")

# The longest first: 'Semi-Senior' is not a 'Senior'.
_LEVELS = {
    "semi-senior": "semi-senior",
    "semi senior": "semi-senior",
    "semisenior": "semi-senior",
    "ssr": "semi-senior",
    "junior": "junior",
    "jr": "junior",
    "senior": "senior",
    "sr": "senior",
    "líder técnico": "lead",
    "lider tecnico": "lead",
    "tech lead": "lead",
    "líder": "lead",
    "lider": "lead",
    "lead": "lead",
}
_LEVEL = re.compile(
    r"(?<!\w)(?:"
    + "|".join(re.escape(word) for word in sorted(_LEVELS, key=len, reverse=True))
    + r")(?!\w)",
    re.IGNORECASE,
)


def validate(
    adapted: AdaptedResume,
    facts: FactsBundle,
    language: Language,
    vocabulary: TechVocabulary,
    *,
    posting: str,
) -> ValidationReport:
    """What the adapted resume says that the facts do not.

    Args:
        adapted: What the model answered.
        facts: The facts it was given.
        language: The language of the resume. Translations are checked only
            if it is not the language of the facts: only then are they
            printed.
        vocabulary: The technologies to recognize. The stacks of the facts are
            added to it.
        posting: The text of the posting. Why the user wants the job speaks of
            it too, so what only the posting says is there no more than a
            warning. '' if there is none.

    Raises:
        ValueError: There is no profile.
    """
    profile = facts.profile
    if profile is None:
        raise ValueError("a resume needs a profile")
    check = _Checker(facts, profile, language, vocabulary)
    issues = [
        *check.statement("headline", adapted.headline),
        *check.statement("summary", adapted.summary),
        *check.entries(_JOB, facts.experiences, adapted.experiences),
        *check.entries(_PROJECT, facts.projects, adapted.projects),
        *_skills(facts, adapted.skills_highlighted),
    ]
    if language != profile.facts_language:
        issues += check.translations(adapted)
    issues += check.interest(adapted.interest, posting)
    return ValidationReport(tuple(issues))


def _own(facts: FactsBundle) -> FactsBundle:
    """The facts without what was added to one resume."""

    def without[T: (Experience, Project)](entries: tuple[T, ...]) -> tuple[T, ...]:
        return tuple(
            replace(entry, bullets=tuple(b for b in entry.bullets if not b.added))
            for entry in entries
        )

    return replace(
        facts,
        experiences=without(facts.experiences),
        projects=without(facts.projects),
    )


class _Checker:
    """What the facts declare, read once, to check each text against it."""

    def __init__(
        self,
        facts: FactsBundle,
        profile: Profile,
        language: Language,
        vocabulary: TechVocabulary,
    ) -> None:
        self._vocabulary = vocabulary.with_names(stacks(facts))
        self._language = language
        self._facts_language = profile.facts_language
        entries: tuple[Experience | Project, ...]
        entries = (*facts.experiences, *facts.projects)
        # Added to this resume, and so in its language: 'once' is 11 in Spanish.
        added = [b.text for entry in entries for b in entry.bullets if b.added]
        self._numbers = _union(
            numbers_in(text, profile.facts_language) for text in texts_of(_own(facts))
        ) | _union(numbers_in(text, language) for text in added)
        self._technologies = self._vocabulary.declared(texts_of(facts))
        self._skills = self._vocabulary.declared(s.name for s in facts.skills)
        self._levels = set(
            _levels(profile.headline, *(job.role for job in facts.experiences))
        )
        self._owners = {
            f"{kind.prefix}:{bullet.id}": kind
            for kind, stored in ((_JOB, facts.experiences), (_PROJECT, facts.projects))
            for entry in stored
            for bullet in entry.bullets
        }
        self._translatable = set(translatable(facts))

    def statement(self, field: str, text: str) -> list[Issue]:
        """A text about no job or project in particular, against every fact."""
        issues = [
            _blocking(
                "invented_number", field, f"{n} appears nowhere in your facts.", str(n)
            )
            for n in sorted(numbers_in(text, self._language) - self._numbers)
        ]
        issues += [
            _blocking(
                "undeclared_tech",
                field,
                f"{name} appears nowhere in your facts.",
                name,
            )
            for name in self._names(self._vocabulary.find(text) - self._technologies)
        ]
        issues += [
            _warning(
                "seniority_claim",
                field,
                f'"{word}" is in no role nor in your headline.',
                word,
            )
            for level, word in _levels(text).items()
            if level not in self._levels
        ]
        return issues

    def interest(self, text: str, posting: str) -> list[Issue]:
        """Why the user wants the job, against every fact and the posting.

        Which of the two a number or a technology is said of, only the user can
        tell: "I have 5 years" is an invention, and "you ask for 5" is not.
        """
        # A posting may be in another language than the resume.
        in_posting = {
            str(n)
            for language in get_args(Language)
            for n in numbers_in(posting, language)
        }
        named = self._vocabulary.implied(self._vocabulary.find(posting))
        in_posting.update(self._names(named))
        return [
            _warning(
                "only_in_posting",
                "interest",
                f"{issue.found} is in the posting and not in your facts:"
                " check that you say it of them, not of yourself.",
                issue.found,
            )
            if issue.severity == "blocking" and issue.found in in_posting
            else issue
            for issue in self.statement("interest", text)
        ]

    def entries(
        self,
        kind: _Kind,
        stored: Sequence[Experience] | Sequence[Project],
        chosen: Iterable[AdaptedEntry],
    ) -> list[Issue]:
        """The jobs or the projects of the answer, with their bullets."""
        by_id = {entry.id: entry for entry in stored}
        seen: set[int] = set()
        issues: list[Issue] = []
        for entry in chosen:
            field = f"{kind.field}:{entry.id}"
            stored_entry = by_id.get(entry.id)
            # Neither is printed, so their bullets are not checked.
            if stored_entry is None:
                issues.append(
                    _warning(
                        "unknown_entry",
                        field,
                        f"No {kind.noun} of your facts has id {entry.id};"
                        " it is not printed.",
                    )
                )
            elif entry.id in seen:
                issues.append(
                    _warning(
                        "duplicate_entry",
                        field,
                        f"This {kind.noun} was listed twice;"
                        " only the first is printed.",
                    )
                )
            else:
                seen.add(entry.id)
                issues += self._bullets(kind, stored_entry, entry.bullets)
        return issues

    def translations(self, adapted: AdaptedResume) -> list[Issue]:
        """Each translation, against its original."""
        issues: list[Issue] = []
        for translation in adapted.translations:
            original, text = translation.original, translation.translation
            # adapt() applies none whose original is not in the facts.
            if original not in self._translatable:
                continue
            field = f"translation:{original}"
            new_numbers = numbers_in(text, self._language)
            new_numbers -= numbers_in(original, self._facts_language)
            issues += [
                _blocking(
                    "invented_number",
                    field,
                    f'{n} is not in "{original}".',
                    str(n),
                    elsewhere=n in self._numbers,
                )
                for n in sorted(new_numbers)
            ]
            new_technologies = self._vocabulary.find(text)
            new_technologies -= self._vocabulary.declared([original])
            issues += [
                _blocking(
                    "undeclared_tech",
                    field,
                    f'{self._vocabulary.name(key)} is not in "{original}".',
                    self._vocabulary.name(key),
                    elsewhere=key in self._technologies,
                )
                for key in self._sorted(new_technologies)
            ]
        return issues

    def _bullets(
        self,
        kind: _Kind,
        entry: Experience | Project,
        chosen: Iterable[AdaptedBullet],
    ) -> list[Issue]:
        own = {f"{kind.prefix}:{bullet.id}": bullet for bullet in entry.bullets}
        stack = self._vocabulary.declared(entry.stack)
        seen: set[str] = set()
        issues: list[Issue] = []
        for bullet in chosen:
            field = bullet.source_id
            original = own.get(field)
            if original is None:
                issues.append(self._elsewhere(kind, field))
                continue
            if field in seen:
                issues.append(
                    _warning(
                        "duplicate_bullet",
                        field,
                        "This bullet was chosen twice; it is printed once.",
                    )
                )
                continue
            seen.add(field)
            new_numbers = numbers_in(bullet.text, self._language)
            new_numbers -= numbers_in(
                original.text,
                self._language if original.added else self._facts_language,
            )
            issues += [
                _blocking(
                    "invented_number",
                    field,
                    f"{n} is not in the original bullet.",
                    str(n),
                    elsewhere=n in self._numbers,
                )
                for n in sorted(new_numbers)
            ]
            declared = stack | self._vocabulary.declared([original.text])
            for key in self._sorted(self._vocabulary.find(bullet.text) - declared):
                name = self._vocabulary.name(key)
                if key in self._skills:
                    issues.append(
                        _warning(
                            "tech_not_in_job",
                            field,
                            f"{name} is in your skills, but not in the original"
                            f" bullet or the stack of its {kind.noun}.",
                            name,
                            elsewhere=True,
                        )
                    )
                else:
                    issues.append(
                        _blocking(
                            "undeclared_tech",
                            field,
                            f"{name} is not in the original bullet, the stack of"
                            f" its {kind.noun} or your skills.",
                            name,
                            elsewhere=key in self._technologies,
                        )
                    )
        return issues

    def _elsewhere(self, kind: _Kind, source_id: str) -> Issue:
        """A bullet that is not one of this entry's."""
        owner = self._owners.get(source_id)
        if owner is None:
            return _warning(
                "unknown_source",
                source_id,
                "No bullet of your facts has this id; it is not printed.",
            )
        where = f"another {owner.noun}" if owner == kind else f"a {owner.noun}"
        return _warning(
            "misplaced_bullet",
            source_id,
            f"This bullet belongs to {where}; it is not printed.",
        )

    def _sorted(self, keys: Iterable[str]) -> list[str]:
        return sorted(keys, key=self._vocabulary.name)

    def _names(self, keys: Iterable[str]) -> list[str]:
        return [self._vocabulary.name(key) for key in self._sorted(keys)]


def _skills(facts: FactsBundle, highlighted: Iterable[int]) -> list[Issue]:
    stored = {skill.id for skill in facts.skills}
    unknown = dict.fromkeys(
        skill_id for skill_id in highlighted if skill_id not in stored
    )
    return [
        _warning(
            "skill_not_declared",
            f"skill:{skill_id}",
            f"No skill of your facts has id {skill_id}; it is ignored.",
        )
        for skill_id in unknown
    ]


def _levels(*texts: str) -> dict[str, str]:
    """The levels the texts claim, each with the first word that claims it."""
    found: dict[str, str] = {}
    for text in texts:
        for match in _LEVEL.finditer(text):
            found.setdefault(_LEVELS[match.group().casefold()], match.group())
    return found


def _union[T](sets: Iterable[set[T]]) -> set[T]:
    result: set[T] = set()
    for found in sets:
        result |= found
    return result


def _blocking(
    code: str, field: str, message: str, found: str, *, elsewhere: bool = False
) -> Issue:
    return Issue("blocking", code, field, message, found, elsewhere)


def _warning(
    code: str,
    field: str,
    message: str,
    found: str | None = None,
    *,
    elsewhere: bool = False,
) -> Issue:
    return Issue("warning", code, field, message, found, elsewhere)
