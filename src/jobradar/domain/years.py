"""How many years of experience a posting asks for, by what it says.

A posting names years for many other things: how old the company is, how long a
degree takes, when a benefit comes. So a figure counts only if something next to
it asks for it, and nothing says that it is about something else.
"""

import re
from dataclasses import dataclass
from functools import lru_cache

from jobradar.domain.normalize import fold
from jobradar.domain.sentences import lines_with, lower, sentences_of


@dataclass(frozen=True)
class YearsAsked:
    """The years of experience a posting asks for.

    Attributes:
        most: The largest figure; of a range, its lowest counts.
        quotes: Every sentence with a figure, in order. Of a very long one, only
            the words around its largest figure.
    """

    most: int
    quotes: tuple[str, ...]


# Folded, as every pattern below. One is here only for 'one year' and 'un año'.
_WORDS = {
    word: number
    for words in (
        "one two three four five six seven eight nine ten",
        "un dos tres cuatro cinco seis siete ocho nueve diez",
    )
    for number, word in enumerate(words.split(), start=1)
}
_NUMBER = rf"\d{{1,2}}|{'|'.join(_WORDS)}"
_OR_MORE = r"\+|plus\b|or more\b|o mas\b"
_YEARS = re.compile(
    # '5', '+5', 'five (5)', '5+'.
    rf"(?<![\w.,$/])(?P<before>\+)?(?P<low>{_NUMBER})(?!\w)\s*(?:\(\d+\)\s*)?"
    rf"(?P<more>{_OR_MORE})?\s*"
    # '-8', 'to 8+', 'a 8'.
    rf"(?P<high>(?:[-–—]|to\b|a\b|y\b|and\b)\s*(?:{_NUMBER})(?!\w)\s*\+?\s*)?"
    rf"(?:{_OR_MORE})?\s*(?:years?|yrs?|anos?)(?!\w)"
    rf"(?P<after>\s*(?:{_OR_MORE}|minimo\b))?"
)

# What asks for the figure: before it, or a few words after.
_ASKS_BEFORE = re.compile(
    r"\b(?:at least|minimum(?: of)?|min|al menos|por lo menos|minim[oa](?: \w+)?"
    r"(?: de)?|mas de|more than|over|with|con|requires?|required"
    r"|experiencia(?: \w+)?(?: de)?|experience(?: of)?)\W*$"
)
_ASKS_AFTER = re.compile(
    r"^\W*(?:[\w/&'’-]+\W+){0,6}?(?:experien\w*|expertise|background|track record"
    r"|trayectoria)\b"
)

# What says that it is about something else.
_ELSE_BEFORE = re.compile(
    r"(?:\b(?:in|over the|within|next|last|past|every|after|hace|en|por|durante"
    r"|carreras?(?: \w+)? de|llevamos|celebrating|just|trained on|ultimos|proximos"
    r"|primeros|menos de|less than)\s+"
    r"(?:(?:the|just|almost|los|las|over|mas de|more than|past|last|next|first"
    r"|ultimos|proximos)\s+)*|\bat )$"
)
_ELSE_AFTER = re.compile(
    r"^\W*(?:old\b|de edad|al ano|de historia|en el mercado|de estudios?|later\b"
    r"|ago\b|anniversar|of (?:tenure|service)|in business\b(?! \w)|de antiguedad)"
)
_COMPANY_BEFORE = re.compile(
    r"\b(?:our|we['’]ve|we have been|somos|empresa|llevamos|hemos|contamos con|compania"
    r"|with us|us for|founded|an? [\w -]*(?:organization|company) with)\b"
)
_COMPANY_AFTER = re.compile(r"\b(?:we help|we specialize|hemos)\b")
# 'For three years' is how long something lasted; 'for 5+ years' asks for it.
_FOR = re.compile(r"\bfor\s+(?:(?:the|over|almost|more than|past|last|next)\s+)*$")
# Higher figures are the age of the company, unless they have a plus sign.
_HIGHEST_ALONE = 15
_LONGEST_QUOTE = 300
# Every line with a figure has one: looking for them first is much cheaper than a
# pattern.
_HINTS = ("year", "yr", "año", "ano")


# Kept in memory by the text, as domain.places does: the list reads them all.
@lru_cache(maxsize=4096)
def years_asked(description_md: str | None) -> YearsAsked | None:
    """The years of experience the posting asks for; None if it gives no figure."""
    figures: list[int] = []
    # A dict for its order, and to say each sentence once.
    quotes: dict[str, None] = {}
    text = description_md or ""
    for line in lines_with(text, lower(text), _HINTS):
        for sentence in sentences_of(line):
            folded = fold(sentence)
            found = _figures(folded)
            if found:
                figures += found.values()
                largest = max(found, key=found.__getitem__)
                quotes[_quote(sentence, folded, largest)] = None
    return YearsAsked(max(figures), tuple(quotes)) if figures else None


def _figures(sentence: str) -> dict[int, int]:
    """The figures a sentence asks for, by where each one starts."""
    return {
        match.start(): _value(match["low"])
        for match in _YEARS.finditer(sentence)
        if _is_asked(sentence, match)
    }


def _quote(sentence: str, folded: str, start: int) -> str:
    """The sentence or, if it is too long to read, the words around a figure.

    Args:
        start: Where the figure starts in the folded sentence.
    """
    if len(sentence) <= _LONGEST_QUOTE:
        return sentence
    words = sentence.split()
    # Counted in words: folding can change how many letters there are.
    first = last = min(len(folded[:start].split()), len(words) - 1)
    # A third before the figure, and the rest after; the marks take 4.
    while first > 0 and len(" ".join(words[first - 1 : last])) <= _LONGEST_QUOTE // 3:
        first -= 1
    while (
        last < len(words)
        and len(" ".join(words[first : last + 1])) <= _LONGEST_QUOTE - 4
    ):
        last += 1
    return (
        ("… " if first > 0 else "")
        + " ".join(words[first:last])
        + (" …" if last < len(words) else "")
    )


def _is_asked(sentence: str, match: re.Match[str]) -> bool:
    before, after = sentence[: match.start()], sentence[match.end() :]
    years = _value(match["low"])
    if years == 0 or (years > _HIGHEST_ALONE and "+" not in match[0]):
        return False
    if _ELSE_BEFORE.search(before) or _ELSE_AFTER.search(after):
        return False
    if _FOR.search(before) and "+" not in match[0]:
        return False
    if _COMPANY_BEFORE.search(before) or _COMPANY_AFTER.search(after):
        return False
    return (
        any(match[group] for group in ("before", "more", "high", "after"))
        or _ASKS_BEFORE.search(before) is not None
        or _ASKS_AFTER.search(after) is not None
    )


def _value(number: str) -> int:
    return _WORDS[number] if number in _WORDS else int(number)
