"""Whether a posting of another country leaves someone abroad a chance.

Most of them never say that they only take who can already work there. So silence
is a no: only one that says it helps with the visa or the move is worth reading.
"""

import re
from functools import lru_cache

from jobradar.domain.entities import SearchProfile, Seniority
from jobradar.domain.normalize import fold
from jobradar.domain.sentences import lines_with, lower, sentences_of
from jobradar.domain.years import years_asked

# Folded, as every pattern below. Read on 2026-12-28 in the 1,453 postings that a
# profile left out only for the place.
_SPONSORS = re.compile(
    r"\b(?:we|can|do|will|happy to|able to)\b.{0,30}\bsponsor\b.{0,20}\bvisas?\b"
    r"|\b(?:offers?|provides?|considers?)\b.{0,20}\bvisa sponsorship\b"
    r"|\bvisa sponsorship\b.{0,10}\b(?:available|offered|provided)\b"
)
_HELPS = re.compile(
    r"\brelocation (?:assistance|support|package|expenses?|bonus|stipend)\b"
)
_NOT = re.compile(r"\b(?:not|no|cannot|unable|without)\b|n['’]t\b")
# 'We aren't able to sponsor visas for every role' comes after 'We do sponsor visas!'.
_NOT_ALWAYS = re.compile(r"\b(?:every|guarantee)\b")
_ABOUT_SPONSORING = re.compile(r"\bsponsor(?:ship)?\b.*\bvisas?\b|\bsponsorship\b")
# An export license is another matter, and conditions are for once there is an offer.
_ANOTHER_MATTER = re.compile(r"\bexport licen[sc]e\b")
_MUST_BE_FROM_THERE = re.compile(
    r"\bmust (?:be|hold|have)\b.{0,60}\bcitizen"
    r"|\brestricted to\b.{0,20}\bcitizens\b"
    r"|\bcitizenship\b.{0,80}\brequired\b"
    r"|\bmay include u\.?s\.? citizenship\b"
    r"|\bu\.?s\.? person status\b"
    r"|\b(?:must|need to|you['’]ll need|have)\b.{0,40}\b(?:authori[sz]ed to work"
    r"|right to work|work authori[sz]ation)\b"
)
_HINTS = ("sponsor", "relocation", "citizen", "person status", "to work", "authoriza")


@lru_cache(maxsize=8192)
def helps_to_move(description_md: str | None) -> bool:
    """Whether it says that they help with the visa or the move, and to anyone."""
    text = description_md or ""
    helps = False
    for line in lines_with(text, lower(text), _HINTS):
        for sentence in map(fold, sentences_of(line)):
            refuses = _NOT.search(sentence) and not _NOT_ALWAYS.search(sentence)
            if not refuses and _SPONSORS.search(sentence):
                helps = True
            elif _MUST_BE_FROM_THERE.search(sentence):
                return False
            elif not refuses:
                helps = helps or _HELPS.search(sentence) is not None
            elif _ABOUT_SPONSORING.search(sentence) or _HELPS.search(sentence):
                if not _ANOTHER_MATTER.search(sentence):
                    return False
    return helps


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
# The most years that a level is asked for; no more than these for the higher ones.
_MOST_YEARS: dict[Seniority, int] = {"no_experience": 1, "junior": 2, "semi_senior": 4}


def is_within_reach(
    title: str, description_md: str | None, profile: SearchProfile
) -> bool:
    """Whether it asks for no more than the levels of the profile.

    By the level its title names and the years its text asks for, since the pages of
    companies give no level. A profile without levels takes any.
    """
    levels = profile.seniority_levels
    if not levels:
        return True
    folded = fold(title)
    named = next((level for level, words in _LEVELS if words.search(folded)), None)
    if named is not None and named not in levels:
        return False
    if any(level not in _MOST_YEARS for level in levels):
        return True
    asked = years_asked(description_md)
    return asked is None or asked.most <= max(_MOST_YEARS[level] for level in levels)
