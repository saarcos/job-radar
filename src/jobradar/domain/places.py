"""Whether a posting seems to take the country of the user, by what it says.

We Work Remotely files most postings under "Anywhere in the World", and starts
their descriptions with a "Headquarters:" line. At times it says where they hire
and at times only where the company is, so that line alone never rules a posting
out: a sentence of the text has to confirm it.
"""

import re
import tomllib
from collections.abc import Collection, Iterable, Iterator
from dataclasses import dataclass
from functools import cache, lru_cache
from importlib import resources
from typing import Literal, NamedTuple, Self

from jobradar.domain.normalize import fold
from jobradar.domain.region import REGIONS, WORLDWIDE, Eligibility, Region

# 'open' takes the user's place, 'no' hires only elsewhere, and 'check' names
# other places without confirming that it hires only there.
Verdict = Literal["open", "check", "no"]


@dataclass(frozen=True)
class PlaceMark:
    """What a posting says of hiring where the user is.

    Attributes:
        verdict: Whether it seems to take them.
        places: The places its line names, in alphabetical order.
        quote: What it is based on: a sentence of the text, or the line.
    """

    verdict: Verdict
    places: tuple[str, ...]
    quote: str


@dataclass(frozen=True)
class Place:
    """A country, or a region of several.

    Attributes:
        name: What the screen calls it.
        country: Its ISO 3166-1 alpha-2 code; None for a region.
        regions: The regions of a search profile that are in it; none for a
            country, since a profile does not say which ones it is in.
    """

    name: str
    country: str | None = None
    regions: frozenset[Region] = frozenset()

    def has(self, country: str, regions: Collection[Region]) -> bool:
        """Whether someone in this country and these regions is in it."""
        return (
            self.country == country
            or "worldwide" in self.regions
            or not self.regions.isdisjoint(regions)
        )


class Places:
    """The places that have a name, to find them in a text."""

    def __init__(
        self, names: dict[str, Place], capitals: dict[str, Place] | None = None
    ) -> None:
        """
        Args:
            names: By their folded name.
            capitals: Those found only as they are written here.
        """
        self._names = names
        self._capitals = capitals or {}
        self._any_case = _any_of(self._names)
        self._as_written = _any_of(self._capitals)

    def in_text(self, text: str) -> frozenset[Place]:
        """Every place the text names."""
        found = {self._names[name] for name in self._any_case.findall(fold(text))}
        found |= {self._capitals[name] for name in self._as_written.findall(text)}
        return frozenset(found)


def parse_places(toml: str) -> Places:
    """The places a TOML document lists, as places.toml does.

    Raises:
        ValueError: A place has no name, a name belongs to two of them, or a
            code or a region is not known.
    """
    document = tomllib.loads(toml)
    names: dict[str, Place] = {}
    capitals: dict[str, Place] = {}
    countries: dict[str, Place] = {}

    def add(place: Place, words: Iterable[str]) -> None:
        for word in words:
            owner = names.setdefault(fold(word), place)
            if owner != place:
                raise ValueError(
                    f"{word!r} names both {owner.country or owner.name}"
                    f" and {place.country or place.name}"
                )

    for code, words in document.get("countries", {}).items():
        if not words:
            raise ValueError(f"{code} has no name")
        countries[code] = Place(words[0], country=code)
        add(countries[code], words)
    for table in ("capitals", "parts"):
        for code, words in document.get(table, {}).items():
            if code not in countries:
                raise ValueError(f"{code} is not a country of the file")
            if table == "parts":
                add(countries[code], words)
            else:
                capitals |= dict.fromkeys(words, countries[code])
    for entry in document.get("region", []):
        unknown = sorted(set(entry["regions"]) - set(REGIONS))
        if unknown:
            raise ValueError(f"unknown regions: {', '.join(unknown)}")
        place = Place(entry["names"][0], regions=frozenset(entry["regions"]))
        add(place, entry["names"])
        capitals |= dict.fromkeys(entry.get("capitals", ()), place)
    return Places(names, capitals)


@cache
def default_places() -> Places:
    """The places in places.toml, read once: it ships inside the package."""
    toml = resources.files("jobradar.domain").joinpath("places.toml")
    return parse_places(toml.read_text(encoding="utf-8"))


def place_mark(
    description_md: str | None,
    eligibility: Eligibility | None,
    country: str | None,
    regions: Collection[Region],
) -> PlaceMark | None:
    """What the posting says of hiring where the user is; None if nothing.

    Args:
        eligibility: The posting's. Only one open to the whole world is read:
            for any other, its source already says where, and the prefilter
            compares it.
        country: Where the user lives; None gives no mark.
        regions: The regions the user belongs to.
    """
    if country is None or eligibility != WORLDWIDE or not description_md:
        return None
    reading = _read(description_md)
    if reading is None:
        return None

    def takes_the_user(places: Iterable[Place]) -> bool:
        return any(place.has(country, regions) for place in places)

    names = tuple(sorted(place.name for place in reading.places))
    if takes_the_user(reading.places):
        return PlaceMark("open", names, reading.line)
    for sentence in reading.sentences:
        if takes_the_user(sentence.places):
            return PlaceMark("open", names, sentence.text)
    if not names:
        return None
    if not reading.ajar:
        for sentence in reading.sentences:
            if sentence.limits:
                return PlaceMark("no", names, sentence.text)
    if "remot" in reading.line.casefold():
        return PlaceMark("check", names, reading.line)
    return None


class _Sentence(NamedTuple):
    """A sentence about where they hire.

    Attributes:
        text: As written, without the marks of Markdown.
        places: The places it names; at least one.
        limits: Whether it says that they hire only there.
    """

    text: str
    places: frozenset[Place]
    limits: bool

    @classmethod
    def of(cls, text: str) -> Self | None:
        """The sentence; None if it is about something else."""
        lowered = text.lower()
        if len(text) > _LONGEST or not _may_name_a_place(lowered):
            return None
        must = _MUST_LIVE.search(lowered) is not None
        limits = must or _LIMITS.search(lowered) is not None
        if not limits and (not _OPENS.search(lowered) or _FOR_A_WHILE.search(lowered)):
            return None
        if _ANOTHER_MATTER.search(lowered) or (not must and _OTHERS.search(lowered)):
            return None
        places = default_places().in_text(text)
        if _FROM_ANYWHERE.search(lowered):
            places |= {_WORLD}
        return cls(text, places, limits) if places else None


class _Reading(NamedTuple):
    """What a description says of places, whoever reads it.

    Attributes:
        line: What follows 'Headquarters:'.
        places: The places the line names.
        sentences: Those about where they hire, in order.
        ajar: Whether it says that other places may do.
    """

    line: str
    places: frozenset[Place]
    sentences: tuple[_Sentence, ...]
    ajar: bool


_LINE = re.compile(r"\s*\**Headquarters:\**[ \t]*(\S[^\n]*)")
_MARKS = re.compile(r"[*_]+")
# Not after a capital: 'the U.S. Government' is one sentence.
_SENTENCE_END = re.compile(r"(?<=[a-z0-9)][.!?])\s+(?=[A-Z¿¡])")

# Longer than any sentence about hiring: a list, or a legal notice.
_LONGEST = 400

_IN = r"\b(?:in|within|from)\b"
_LIVE = r"\b(?:based|located|resid(?:e|ing|ents?)|liv(?:e|ing)|situated)\b"
_PEOPLE = r"\b(?:candidates?|applicants?|applications|people|someone|individuals)\b"

# 'Anywhere in the US' is not anywhere.
_FROM_ANYWHERE = re.compile(r"\bwork from anywhere\b(?! (?:in|within|across)\b)")
_WORLD = Place("Worldwide", regions=frozenset({"worldwide"}))
_MUST_LIVE = re.compile(
    rf"\b(?:must|needs? to|required to|ha(?:ve|s) to)\b[^.;]{{0,40}}{_LIVE}"
    rf"[^.;]{{0,20}}{_IN}"
)
_LIMITS = re.compile(
    "|".join(
        (
            rf"\b(?:role|position|job|opportunity)\b[^.;]{{0,30}}\bremote\b"
            rf"[^.;]{{0,20}}{_IN}",
            r"\bremote(?:ly)? (?:\(|within |from )",
            r"\bbased remotely in\b",
            r"\bremote (?:position|role|job) based in\b",
            r"\b(?:open only to|only open to|open to|only (?:hir|consider|accept)\w*)\b"
            rf"[^.;]{{0,50}}{_IN}",
            rf"\b(?:looking for|considering) {_PEOPLE}[^.;]{{0,20}}{_IN}",
        )
    )
)
_OPENS = re.compile(
    "|".join(
        (
            r"\bremote(?:ly)?\b[^.;]{0,15}\b(?:in|within|from|across)\b",
            _FROM_ANYWHERE.pattern,
            r"\b(?:open to|hir(?:e|ing)|consider(?:ing)?|accept(?:ing)?|welcome"
            r"|interested in)\b[^.;]{0,40}\b(?:in|from|within|across)\b",
            rf"{_PEOPLE}[^.;]{{0,20}}\b(?:in|from|within|across|based|located)\b",
            rf"\b(?:engineer|developer|you)\b[^.;]{{0,20}}{_LIVE}",
        )
    )
)
# 'Not eligible to be hired in CA' says nothing of the other places, and pay
# depends on the place too.
_ANOTHER_MATTER = re.compile(
    r"\b(?:not|unable|cannot|except|excluding|salary|compensation|pay|benefits?"
    r"|sponsorship|equal opportunity)\b"
)
# Who else is somewhere. Only 'you must live in' is clear next to one of them: 'by
# our customer's rules, you must be located in the US'.
_OTHERS = re.compile(r"\b(?:teams?|customers?|clients?|headquartered|offices?)\b")
# 'Work from anywhere, 4 weeks a year' is a benefit.
_FOR_A_WHILE = re.compile(r"\b(?:days?|weeks?|months?)\b")
_AJAR = ("other locations will be considered", "any country in which")

# Every sentence that the patterns above find has one of the first and one of the
# second. Looking for them first is what makes reading hundreds of descriptions
# fast: few lines have both, and a plain search costs far less than a pattern.
_HINTS = (
    "remote",
    "based",
    "locat",
    "resid",
    "live",
    "living",
    "situated",
    "hir",
    "open to",
    "open only to",
    "consider",
    "accept",
    "candidate",
    "applica",
    "welcome",
    "interested",
    "anywhere",
    "people",
    "someone",
    "individual",
)
_BEFORE_A_PLACE = (
    " in ",
    " within ",
    " from ",
    " across ",
    "based",
    "located",
    "remote (",
    "resid",
    "live",
    "living",
    "situated",
)


# Kept in memory, by the text itself: a list shows the same descriptions each
# time it loads, and one that a sync changes is another text. More than the
# postings that have ever been open at once.
@lru_cache(maxsize=4096)
def _read(description_md: str) -> _Reading | None:
    match = _LINE.match(description_md)
    if match is None:
        return None
    line = match[1].strip()
    body = description_md[match.end() :]
    # As long as the body, so that a place in one is the same in the other: only
    # this letter grows in lower case.
    lowered = body.replace("İ", "I").lower()
    return _Reading(
        line,
        default_places().in_text(line),
        tuple(_about_hiring(body, lowered)),
        any(phrase in lowered for phrase in _AJAR),
    )


def _about_hiring(body: str, lowered: str) -> Iterator[_Sentence]:
    for line in _hinted_lines(body, lowered):
        for text in _SENTENCE_END.split(_MARKS.sub("", line).strip(" -#")):
            sentence = _Sentence.of(text)
            if sentence is not None:
                yield sentence


def _hinted_lines(body: str, lowered: str) -> Iterator[str]:
    """The lines that may have a sentence about where they hire, in order.

    Goes from one hint to the next instead of line by line: most lines have none.
    """
    found: dict[int, int] = {}
    for hint in _HINTS:
        at = lowered.find(hint)
        while at != -1:
            end = lowered.find("\n", at)
            end = len(body) if end == -1 else end
            found[lowered.rfind("\n", 0, at) + 1] = end
            at = lowered.find(hint, end)
    for start, end in sorted(found.items()):
        if _may_name_a_place(lowered[start:end]):
            yield body[start:end]


def _may_name_a_place(lowered: str) -> bool:
    return any(word in lowered for word in _BEFORE_A_PLACE)


def _any_of(names: Iterable[str]) -> re.Pattern[str]:
    # The longest first: 'New Mexico' is not Mexico.
    ordered = sorted(names, key=len, reverse=True)
    if not ordered:
        # Matches nothing; an empty option would match everywhere.
        return re.compile(r"(?!)")
    return re.compile(rf"(?<!\w)(?:{'|'.join(map(re.escape, ordered))})(?!\w)")
