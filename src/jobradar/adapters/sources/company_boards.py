"""What the job pages of companies have in common, whatever site hosts them.

A page lists every job of its company, of any kind and in any office: here is
which ones are kept, and where each one hires.
"""

import logging
import re
import tomllib
from collections.abc import Callable, Iterable, Mapping, Sequence
from concurrent.futures import ThreadPoolExecutor
from functools import cache
from importlib import resources
from typing import Any

import httpx2

from jobradar.domain import normalize
from jobradar.domain.entities import RawJob
from jobradar.domain.places import Place, Places, default_places
from jobradar.domain.prefilter import first_mention
from jobradar.domain.region import Eligibility, Region
from jobradar.domain.role_words import default_roles

logger = logging.getLogger(__name__)

# The largest page, SpaceX's, was 43 MB on 2026-12-28.
_TIMEOUT_SECONDS = 60.0
# At once, of over 60 in each site.
_PAGES_AT_ONCE = 6

# Where our payload keeps every place a title is offered in.
PLACES = "all_places"

# What a title mentions if the job is about software, besides the roles of a search.
# Not 'engineer' alone: at SpaceX most of them build rockets.
_SOFTWARE = (
    "software",
    "developer",
    "programmer",
    "desarrollador",
    "desarrolladora",
    "analytics engineer",
    "applied AI",
    "AI engineer",
    "automation engineer",
    "cloud engineer",
    "forward deployed",
    "infrastructure engineer",
    "member of technical staff",
    "product engineer",
    "research engineer",
    "security engineer",
    "solutions engineer",
    "support engineer",
    "test automation",
    "web engineer",
)

_BETWEEN_PLACES = re.compile(r"[;|/•]|\bor\b")
# 'Austin, TX'. After a comma and in capitals: IN and OR are words too.
_STATE = re.compile(
    r",\s*(?:(?P<US>A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]"
    r"|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])|(?P<CA>AB|BC|ON|QC))\b"
)
# The cities that pages name with no country, on 2026-12-28. Not in places.toml:
# there, a description that mentions the office in London would name a place to hire.
_CITIES = {
    "AU": ("Melbourne", "Sydney"),
    "BR": ("Curitiba", "Rio de Janeiro", "São Paulo"),
    "CA": ("Kitchener", "Montreal", "Toronto", "Vancouver", "Waterloo"),
    "CH": ("Zurich",),
    "CN": ("Shanghai",),
    "DE": ("Berlin", "Munich"),
    "ES": ("Barcelona", "Madrid"),
    "FR": ("Marseille", "Paris"),
    "GB": ("London",),
    "IE": ("Cork", "Dublin"),
    "IL": ("Tel Aviv",),
    "IN": ("Bangalore", "Bengaluru", "Chennai", "Gurugram", "Hyderabad", "Pune"),
    "IS": ("Reykjavík",),
    "JP": ("Tokyo",),
    "NL": ("Amsterdam",),
    "PL": ("Warsaw",),
    "PT": ("Aveiro", "Lisbon"),
    "RO": ("Bucharest",),
    "US": (
        *("Atlanta", "Austin", "Boston", "Chicago", "Dallas", "Denver", "Los Angeles"),
        *("Miami", "NYC", "Palo Alto", "Philadelphia", "Pittsburgh", "Princeton"),
        *("Raleigh", "San Francisco", "Seattle", "SF"),
        *("Cottonwood Heights", "Any SpaceX Site"),
    ),
}
_AREAS: dict[str, tuple[Region, ...]] = {
    "Global": ("worldwide",),
    "International": ("worldwide",),
    "Anywhere": ("worldwide",),
    "AMER": (
        *("americas", "north_america", "latam"),
        *("central_america", "south_america"),
    ),
    "NAMER": ("north_america",),
}


@cache
def companies_on(site: str) -> Mapping[str, str]:
    """The names of the companies of companies.toml with a page on a site, by board.

    The file ships inside the package, as places.toml does.

    Args:
        site: A table of the file: 'greenhouse' or 'ashby'.
    """
    toml = resources.files("jobradar.adapters.sources").joinpath("companies.toml")
    companies: dict[str, dict[str, str]] = tomllib.loads(
        toml.read_text(encoding="utf-8")
    )
    return companies[site]


def fetch_boards(
    boards: Iterable[str],
    address: Callable[[str], str],
    read: Callable[[str, dict[str, Any]], list[RawJob]],
    transport: httpx2.BaseTransport | None = None,
) -> list[RawJob]:
    """The postings of every board, several boards at once.

    One that does not answer fails them all: with its postings missing, absence
    means nothing, and the failed sync run closes nothing. One that is gone is not
    a failure: its company moved, and so its postings are closed.

    Args:
        boards: The ids of the pages.
        address: Where the API gives the board with this id.
        read: The postings to keep out of what the API gave for a board.
        transport: What answers the requests, for the tests.
    """
    with (
        httpx2.Client(transport=transport, timeout=_TIMEOUT_SECONDS) as client,
        ThreadPoolExecutor(_PAGES_AT_ONCE) as pool,
    ):

        def fetch(board: str) -> list[RawJob]:
            body = _get(client, address(board))
            if body is None:
                logger.warning("%s is gone: is the company elsewhere?", address(board))
                return []
            return read(board, body)

        return [raw for raws in pool.map(fetch, boards) for raw in raws]


# Once more: with over a hundred requests in each sync, one is lost now and then.
def _get(client: httpx2.Client, url: str) -> dict[str, Any] | None:
    try:
        response = client.get(url)
        failed = response.is_server_error
    except httpx2.TransportError:
        failed = True
    if failed:
        response = client.get(url)
    if response.status_code == httpx2.codes.NOT_FOUND:
        return None
    response.raise_for_status()
    body: dict[str, Any] = response.json()
    return body


def is_software(title: str) -> bool:
    """Whether the title is of a job that this app is for."""
    return first_mention(title, _software_words()) is not None


@cache
def _software_words() -> tuple[str, ...]:
    return (*(word for role in default_roles() for word in role.words), *_SOFTWARE)


def with_places(
    items: Iterable[dict[str, Any]], places_of: Callable[[dict[str, Any]], list[str]]
) -> list[dict[str, Any]]:
    """Each posting with the places of every one with its title, under PLACES.

    A company lists a job once per office, and they are stored as one posting: it
    hires wherever any of them does.
    """
    items = list(items)
    places: dict[str, dict[str, None]] = {}
    for item in items:
        found = places.setdefault(normalize.title(item["title"]), {})
        found.update(dict.fromkeys(filter(None, places_of(item))))
    return [
        {**item, PLACES: list(places[normalize.title(item["title"])])} for item in items
    ]


# More than these do not fit in a line of the list of postings.
_MAX_PLACES_NAMED = 3


def region_hint(places: Sequence[str]) -> str | None:
    """The places in one line, as the page names them; None if it names none."""
    if len(places) > _MAX_PLACES_NAMED:
        return f"{places[0]} and {len(places) - 1} more places"
    return "; ".join(places) or None


def eligibility_of(places: Iterable[str]) -> Eligibility | None:
    """Where they hire; None if no place is known, as in 'Remote' alone."""
    regions: set[Region] = set()
    countries: set[str] = set()
    for text in places:
        for part in _BETWEEN_PLACES.split(text):
            for place in _named(part):
                regions |= place.regions
                if place.country is not None:
                    countries.add(place.country)
    # Next to Texas, or to Atlanta, it is the state.
    if "US" in countries:
        countries.discard("GE")
    if not regions and not countries:
        return None
    return Eligibility(frozenset(regions), frozenset(countries))


# From the surest to the least: neither 'Dublin, CA' nor 'Dublin, Ohio' is in Ireland.
def _named(text: str) -> Iterable[Place]:
    if state := _STATE.search(text):
        return [Place(text, country=state.lastgroup)]
    cities = _more_places().in_text(text)
    named = default_places().in_text(text)
    american = {place for place in cities if place.country == "US"}
    return named | american if named else cities


@cache
def _more_places() -> Places:
    cities = {
        normalize.fold(city): Place(city, country=code)
        for code, names in _CITIES.items()
        for city in names
    }
    areas = {
        normalize.fold(name): Place(name, regions=frozenset(regions))
        for name, regions in _AREAS.items()
    }
    return Places(cities | areas)
