"""Which stored postings a search profile shows: pure rules, no LLM.

Nothing here is stored: the rules run when postings are read, so editing a
profile takes effect on the next query. Every rule reads description_md,
never the source's HTML.
"""

import re
import unicodedata
from collections.abc import Callable, Collection, Iterable, Iterator
from datetime import datetime, timedelta
from functools import cache
from typing import Literal, NamedTuple

from jobradar.domain.entities import SearchProfile, StoredPosting
from jobradar.domain.region import allows

# In the order they run, the order of IMPLEMENTATION.md §6.
Rule = Literal[
    "freshness",
    "region",
    "status",
    "applied",
    "seniority",
    "title_seniority",
    "excluded_keyword",
    "include_keyword",
    "language",
]


class Rejection(NamedTuple):
    """Why a profile leaves a posting out.

    Attributes:
        rule: The rule that left it out.
        detail: What made it fail, for a person reviewing the filter
            ('posted 75 days ago', 'manager').
    """

    rule: Rule
    detail: str


# Descriptions keep URLs written as link text ("URL: https://acme.dev/python"):
# a keyword inside one is not a mention.
_URL = re.compile(r"(?:https?://|www\.)\S+", re.IGNORECASE)


def matches(
    posting: StoredPosting,
    profile: SearchProfile,
    now: datetime,
    *,
    ignore: Collection[Rule] = (),
) -> bool:
    """Whether the profile shows this posting.

    Stops at the first rule the posting fails. Most postings fail a cheap one,
    and looking for keywords in a description is most of what filtering costs.

    Args:
        now: The current time, given so the rules stay pure.
        ignore: Rules that do not count, such as 'status' to list the
            dismissed postings.
    """
    return all(failed.rule in ignore for failed in _failures(posting, profile, now))


def reasons(
    posting: StoredPosting, profile: SearchProfile, now: datetime
) -> list[Rejection]:
    """Every rule the posting fails, at most one per rule, in rule order.

    Args:
        now: The current time, given so the rules stay pure.
    """
    return list(_failures(posting, profile, now))


# One at a time, so whoever needs only the first failure does not pay for the
# rest: each rule is a function that runs when its turn comes.
def _failures(
    posting: StoredPosting, profile: SearchProfile, now: datetime
) -> Iterator[Rejection]:
    title = posting.title
    rules: list[tuple[Rule, Callable[[], str | None]]] = [
        ("freshness", lambda: _freshness(posting, profile, now)),
        ("region", lambda: _region(posting, profile)),
        ("status", lambda: _status(posting)),
        ("applied", lambda: _applied(posting)),
        ("seniority", lambda: _seniority(posting, profile)),
        ("title_seniority", lambda: _first_mention(title, profile.exclude_seniority)),
        ("excluded_keyword", lambda: _first_mention(title, profile.exclude_keywords)),
        ("include_keyword", lambda: _no_keyword(posting, profile)),
        ("language", lambda: _language(posting, profile)),
    ]
    for rule, failure in rules:
        detail = failure()
        if detail is not None:
            yield Rejection(rule, detail)


# An expiry date wins over the age: We Work Remotely keeps the original
# pubDate when a posting is renewed, and one 88 days old in the feed was still
# open. Only a future expiry counts, as in the veto on closing.
def _freshness(
    posting: StoredPosting, profile: SearchProfile, now: datetime
) -> str | None:
    if posting.expires_at is not None:
        if posting.expires_at > now:
            return None
        return f"expired on {posting.expires_at.date().isoformat()}"
    if posting.posted_at is None:
        return None
    age = now - posting.posted_at
    if age <= timedelta(days=profile.max_age_days):
        return None
    return f"posted {age.days} days ago"


def _region(posting: StoredPosting, profile: SearchProfile) -> str | None:
    eligibility = posting.eligibility
    if eligibility is None or allows(eligibility, profile.country, profile.regions):
        return None
    places = sorted(eligibility.regions) + sorted(eligibility.countries)
    return f"open to {', '.join(places)}"


def _status(posting: StoredPosting) -> str | None:
    return "dismissed" if posting.status == "dismissed" else None


# Not part of the status: the list of dismissed postings ignores that rule, and
# one the user applied to is in no list.
def _applied(posting: StoredPosting) -> str | None:
    return "applied" if posting.applied else None


# Only some sources publish a seniority: a posting without one is kept.
def _seniority(posting: StoredPosting, profile: SearchProfile) -> str | None:
    hint = posting.seniority_hint
    if not profile.seniority_levels or hint is None or hint in profile.seniority_levels:
        return None
    return hint


def _no_keyword(posting: StoredPosting, profile: SearchProfile) -> str | None:
    if not profile.include_keywords:
        return None
    text = f"{posting.title}\n{posting.description_md or ''}"
    if _first_mention(text, profile.include_keywords) is not None:
        return None
    return "none in title or description"


def _language(posting: StoredPosting, profile: SearchProfile) -> str | None:
    if not profile.languages or posting.language in profile.languages:
        return None
    return posting.language or "undetected"


def _first_mention(text: str, words: Iterable[str]) -> str | None:
    """The first of the words that the text mentions, as the profile wrote it.

    Whole words, ignoring case and accents: "lider" matches "Líder", and
    "lead" does not match "Leading".
    """
    folded = _fold(_URL.sub(" ", text))
    for word in words:
        pattern = _pattern(word)
        if pattern is not None and pattern.search(folded):
            return word
    return None


@cache
def _pattern(word: str) -> re.Pattern[str] | None:
    parts = _fold(word).split()
    if not parts:
        return None
    # Any run of spaces between the parts: "head of" matches "Head  of".
    body = r"\s+".join(re.escape(part) for part in parts)
    return re.compile(rf"(?<!\w){body}(?!\w)")


def _fold(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(char for char in decomposed if not unicodedata.combining(char))
    return stripped.casefold()
