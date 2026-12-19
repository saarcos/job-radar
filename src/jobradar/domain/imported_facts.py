"""Facts that a model read from the user's resume or from their own words.

They are a draft: nothing is stored until the user reviews it. What is stored
is what every resume is checked against, so a made-up fact would never be found
later: here is where the draft is compared with what it came from.
"""

import re
from collections.abc import Callable, Iterable, Iterator
from dataclasses import dataclass
from typing import Annotated

from pydantic import AfterValidator, BaseModel

from jobradar.domain.language import Language
from jobradar.domain.normalize import fold
from jobradar.domain.numbers import numbers_in
from jobradar.domain.tech_vocabulary import TechVocabulary

_MONTH = re.compile(r"(19|20)[0-9]{2}-(0[1-9]|1[0-2])")


# Emptied and not refused: the answer is already paid for, and the user can
# fill it in. Without the month, a date is not one a resume can print.
def _month_or_empty(text: str) -> str:
    return text if _MONTH.fullmatch(text) else ""


Month = Annotated[str, AfterValidator(_month_or_empty)]


# No field of these has a default: see LLMClient.complete_structured. A text
# is '' when it is not stated.
class ImportedLink(BaseModel):
    label: str
    url: str


class ImportedProfile(BaseModel):
    """Who the user is, as far as it was stated."""

    full_name: str
    headline: str
    location: str
    email: str
    phone: str
    links: list[ImportedLink]
    facts_language: Language
    summary: str


class ImportedExperience(BaseModel):
    """A job.

    Its dates come also as they were written, such as '2019 - 2021'. The
    questions are for the user: what would make its bullets stronger.
    """

    role: str
    company: str
    location: str
    dates: str
    start_date: Month  # '2024-05'
    end_date: Month
    current: bool
    stack: list[str]
    bullets: list[str]
    questions: list[str]


class ImportedProject(BaseModel):
    name: str
    kind: str
    repo_url: str
    live_url: str
    stack: list[str]
    bullets: list[str]
    questions: list[str]


class ImportedEducation(BaseModel):
    degree: str
    institution: str
    location: str
    dates: str
    graduation_date: Month


class ImportedSkill(BaseModel):
    category: str
    name: str


class ImportedCertification(BaseModel):
    name: str
    issuer: str
    dates: str
    issued_date: Month
    url: str


class ImportedFacts(BaseModel):
    """What a model answers when it reads who the user is."""

    profile: ImportedProfile
    experiences: list[ImportedExperience]
    projects: list[ImportedProject]
    education: list[ImportedEducation]
    skills: list[ImportedSkill]
    certifications: list[ImportedCertification]


@dataclass(frozen=True)
class Doubt:
    """Something in the draft that may not come from the user.

    Attributes:
        text: The text in doubt, as the draft has it.
        message: What is wrong with it.
    """

    text: str
    message: str


def not_as_in_the_pdf(facts: ImportedFacts, pdf_text: str) -> list[Doubt]:
    """What the model did not copy as the PDF has it.

    How the PDF cuts its lines, its capitals and accents and the shape of its
    quotes and dashes make no difference.
    """
    whole = _squeezed(pdf_text)

    def about_statement(text: str) -> str | None:
        if _squeezed(text) in whole:
            return None
        return "The PDF does not say it like this."

    def about_name(text: str) -> str | None:
        return None if _names(pdf_text, text) else f"{text}: not in the PDF."

    return _doubts(
        (about_statement, (*_statements(facts), *_titles(facts))),
        (about_name, (*_proper_names(facts), *_stacks_and_skills(facts))),
    )


def not_in_what_was_typed(
    facts: ImportedFacts, text: str, vocabulary: TechVocabulary
) -> list[Doubt]:
    """The numbers, the technologies and the names that the user did not write.

    They wrote in a hurry and the model words it better, so what can be a matter
    of wording, as a role, is not compared.
    """
    language = facts.profile.facts_language
    numbers = numbers_in(text, language)
    technologies = vocabulary.find(text)
    # Whoever types 'go' or 'golang' in a hurry means Go if the model took it so.
    for entry in _stacks_and_skills(facts):
        technologies |= {
            key
            for key in vocabulary.named_by(entry)
            if any(_names(text, name) for name in vocabulary.names(key))
        }
    technologies = vocabulary.implied(technologies)

    def about_statement(statement: str) -> str | None:
        new = sorted(numbers_in(statement, language) - numbers)
        unknown = vocabulary.find(statement) - technologies
        missing = [*map(str, new), *sorted(map(vocabulary.name, unknown))]
        return f"{', '.join(missing)}: not in what you wrote." if missing else None

    def about_name(name: str) -> str | None:
        return None if _names(text, name) else f"{name}: not in what you wrote."

    def about_technology(name: str) -> str | None:
        return None if vocabulary.named_by(name) & technologies else about_name(name)

    return _doubts(
        (about_statement, _statements(facts)),
        (about_name, _proper_names(facts)),
        (about_technology, _stacks_and_skills(facts)),
    )


def _doubts(
    *checks: tuple[Callable[[str], str | None], Iterable[str]],
) -> list[Doubt]:
    """What each check says of its texts, once each. One not stated is no doubt."""
    messages = {
        text: message
        for about, texts in checks
        for text in texts
        if text and (message := about(text))
    }
    return [Doubt(text, message) for text, message in messages.items()]


def _statements(facts: ImportedFacts) -> Iterator[str]:
    yield facts.profile.summary
    for entry in _entries(facts):
        yield from entry.bullets


def _titles(facts: ImportedFacts) -> Iterator[str]:
    yield facts.profile.headline
    for job in facts.experiences:
        yield job.role
    for degree in facts.education:
        yield degree.degree


def _proper_names(facts: ImportedFacts) -> Iterator[str]:
    for job in facts.experiences:
        yield job.company
    for project in facts.projects:
        yield project.name
    for degree in facts.education:
        yield degree.institution
    for certification in facts.certifications:
        yield certification.name
        yield certification.issuer


def _stacks_and_skills(facts: ImportedFacts) -> Iterator[str]:
    for entry in _entries(facts):
        yield from entry.stack
    for skill in facts.skills:
        yield skill.name


def _entries(
    facts: ImportedFacts,
) -> tuple[ImportedExperience | ImportedProject, ...]:
    return (*facts.experiences, *facts.projects)


_QUOTES = str.maketrans("‘’“”", "''\"\"")


# Accents do not count: who types in a hurry leaves them out, and a PDF can draw
# them apart from their letter. fold() also splits two letters drawn as one ('fi').
def _plain(text: str) -> str:
    return fold(text).translate(_QUOTES)


def _squeezed(text: str) -> str:
    """The text with no spaces nor dashes: a PDF cuts a word at the end of a line."""
    return re.sub(r"[\s\u00ad\u2010-\u2015-]+", "", _plain(text))


def _names(text: str, name: str) -> bool:
    """Whether the text has the name as a whole word: 'SQL' is not in 'PostgreSQL'."""
    words = r"\s+".join(re.escape(word) for word in _plain(name).split())
    pattern = rf"(?<![\w#+.&]){words}(?![\w#+&])"
    return re.search(pattern, _plain(text)) is not None
