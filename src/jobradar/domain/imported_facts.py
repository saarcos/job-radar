"""Facts that a model read from the user's resume or from their own words.

They are a draft: nothing is stored until the user reviews it. What is stored
is what every resume is checked against, so a made-up fact would never be found
later: here is where the draft is compared with what it came from.
"""

import re
import unicodedata
from collections.abc import Callable, Iterator
from dataclasses import dataclass
from typing import Annotated

from pydantic import AfterValidator, BaseModel

from jobradar.domain.language import Language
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
    """A job. Its dates come also as they were written, such as '2019 - 2021'."""

    role: str
    company: str
    location: str
    dates: str
    start_date: Month  # '2024-05'
    end_date: Month
    current: bool
    stack: list[str]
    bullets: list[str]


class ImportedProject(BaseModel):
    name: str
    kind: str
    repo_url: str
    live_url: str
    stack: list[str]
    bullets: list[str]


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
        text: The summary, bullet, technology or skill, as the draft has it.
        message: What is wrong with it.
    """

    text: str
    message: str


def not_as_in_the_pdf(facts: ImportedFacts, pdf_text: str) -> list[Doubt]:
    """What the model did not copy as the PDF has it.

    How the PDF cuts its lines, its capitals and the shape of its quotes and
    dashes make no difference.
    """
    whole = _squeezed(pdf_text)
    return _doubts(
        facts,
        lambda statement: (
            None
            if _squeezed(statement) in whole
            else "The PDF does not say it like this."
        ),
        lambda name: None if _names(pdf_text, name) else "It is not in the PDF.",
    )


def not_in_what_was_typed(
    facts: ImportedFacts, text: str, vocabulary: TechVocabulary
) -> list[Doubt]:
    """The numbers and technologies that the user did not write.

    They wrote in a hurry and the model words it better, so only what cannot be
    a matter of wording is compared.
    """
    language = facts.profile.facts_language
    numbers = numbers_in(text, language)
    technologies = vocabulary.find(text)
    for name in _stacks_and_skills(facts):
        # Whoever types 'go' in a hurry means Go if the model took it as one.
        if _names(text, name):
            technologies |= vocabulary.named_by(name)
    technologies = vocabulary.implied(technologies)

    def statement_doubt(statement: str) -> str | None:
        new = [
            str(number) for number in sorted(numbers_in(statement, language) - numbers)
        ]
        unknown = vocabulary.find(statement) - technologies
        new += sorted(vocabulary.name(key) for key in unknown)
        return f"{', '.join(new)}: not in what you wrote." if new else None

    def name_doubt(name: str) -> str | None:
        if _names(text, name) or vocabulary.named_by(name) & technologies:
            return None
        return f"{name}: not in what you wrote."

    return _doubts(facts, statement_doubt, name_doubt)


type _Check = Callable[[str], str | None]


def _doubts(facts: ImportedFacts, statement: _Check, name: _Check) -> list[Doubt]:
    """What each check says of the texts the validator will take as true."""
    messages = {text: statement(text) for text in _statements(facts)}
    messages |= {text: name(text) for text in _stacks_and_skills(facts)}
    return [Doubt(text, message) for text, message in messages.items() if message]


def _statements(facts: ImportedFacts) -> Iterator[str]:
    if facts.profile.summary:
        yield facts.profile.summary
    for entry in _entries(facts):
        yield from entry.bullets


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


# What a PDF draws in another way: NFKC joins an accent kept apart from its
# letter, and casefold() splits two letters kept as one ('fi').
def _plain(text: str) -> str:
    return unicodedata.normalize("NFKC", text).translate(_QUOTES).casefold()


def _squeezed(text: str) -> str:
    """The text with no spaces nor dashes: a PDF cuts a word at the end of a line."""
    return re.sub(r"[\s\u00ad\u2010-\u2015-]+", "", _plain(text))


def _names(text: str, name: str) -> bool:
    """Whether the text has the name as a whole word: 'SQL' is not in 'PostgreSQL'."""
    words = r"\s+".join(re.escape(word) for word in _plain(name).split())
    pattern = rf"(?<![\w#+.&]){words}(?![\w#+&])"
    return re.search(pattern, _plain(text)) is not None
