"""The level a posting asks for, by its title and its text.

Few sources publish one, and it can disagree with the text.
"""

import re

from jobradar.domain.entities import Seniority
from jobradar.domain.normalize import fold
from jobradar.domain.years import years_asked

# Folded, as every pattern below.
_LEVELS: tuple[tuple[Seniority, re.Pattern[str]], ...] = (
    (
        "expert",
        # A 'Member of Technical Staff' can be of any level.
        re.compile(
            r"(?<!technical )\bstaff\b|\b(?:principal|lead|manager|director|head|vp"
            r"|vice president|chief|distinguished|lider|jefe|jefa|gerente)\b"
        ),
    ),
    ("senior", re.compile(r"(?<!semi )(?<!semi-)\b(?:senior|sr|snr)\b")),
)
_BEGINNER = re.compile(
    r"\b(?:junior|jr|intern|internship|trainee|apprentice|graduate|new grad"
    r"|entry[ -]level|associate|level (?:1|i)|practicante|pasante|pasantia|becari[oa]"
    r"|aprendiz|sin experiencia"
    # The first of a ladder. Not any 'I': 'I-0001 Java Developer'.
    r"|(?:engineer|developer|programmer|analyst|tester|scientist|designer"
    r"|desarrollador|desarrolladora|ingeniero|ingeniera|analista) (?:1|i))\b"
)
_BEGINNER_LEVELS: tuple[Seniority, ...] = ("no_experience", "junior")

# The most years that a level is asked for; no more than these for the higher ones.
MOST_YEARS: dict[Seniority, int] = {"no_experience": 1, "junior": 2, "semi_senior": 4}


def named_level(title: str) -> Seniority | None:
    """The level above semi senior that a title names; None if it names none."""
    folded = fold(title)
    return next((level for level, words in _LEVELS if words.search(folded)), None)


def takes_beginners(
    title: str, description_md: str | None, seniority_hint: str | None
) -> bool:
    """Whether it says that someone who starts in that work can apply.

    The years it asks for win over what its title and its source call it. One that
    says nothing of its level does not say that it takes them.

    Args:
        seniority_hint: The level as the source's own value.
    """
    beginner = _BEGINNER.search(fold(title)) is not None
    level = named_level(title)
    # 'Junior to Senior' takes both; an 'Internship Program Manager' is no intern.
    if level == "expert" or (level == "senior" and not beginner):
        return False
    asked = years_asked(description_md)
    if asked is not None:
        return asked.most <= MOST_YEARS["junior"]
    return beginner or seniority_hint in _BEGINNER_LEVELS


def accepts_beginners(levels: tuple[Seniority, ...]) -> bool:
    """Whether these are the levels of someone who would take a beginner's job.

    Args:
        levels: Those of a search profile; none accepts any.
    """
    return not levels or any(level in levels for level in _BEGINNER_LEVELS)
