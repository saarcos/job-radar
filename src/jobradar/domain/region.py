"""Where applicants may be: one vocabulary for every source.

Each adapter translates its source's own words ("USA Only", a list of
countries, "remote_local" with its countries) into an Eligibility; the
prefilter compares it with where the user is. The raw words stay in
region_hint and in the payload.
"""

from collections.abc import Collection
from dataclasses import dataclass
from typing import Literal, get_args

# Every value the sources were seen to use on 2026-12-11, and nothing coarser:
# a country is a country code, never a region ("USA Only" is US).
Region = Literal[
    "worldwide",
    "americas",
    "north_america",
    "latam",
    "central_america",
    "south_america",
    "europe",
    "emea",
    "asia",
    "africa",
    "oceania",
]
REGIONS: tuple[Region, ...] = get_args(Region)


@dataclass(frozen=True)
class Eligibility:
    """Where applicants may be, as their source says it.

    A posting is open to anyone in any of its countries or regions: a Get on
    Board posting can name four countries and Central America at once.

    Attributes:
        regions: Regions applicants may be in; 'worldwide' means anywhere.
        countries: Countries applicants may be in, as ISO 3166-1 alpha-2
            codes ('EC', 'US').
    """

    regions: frozenset[Region] = frozenset()
    countries: frozenset[str] = frozenset()


WORLDWIDE = Eligibility(regions=frozenset({"worldwide"}))


def allows(
    eligibility: Eligibility | None, country: str | None, regions: Collection[Region]
) -> bool:
    """Whether someone in this country and these regions may apply.

    Args:
        eligibility: The posting's; None when its source does not say, which
            allows anyone: hiding a posting for lack of data loses it for good.
        country: Where the user lives; None if the profile does not say.
        regions: The regions the user belongs to. A country does not imply
            its regions: the profile lists them.
    """
    # A profile that says nothing about where the user is turns the rule off.
    if country is None and not regions:
        return True
    if eligibility is None or "worldwide" in eligibility.regions:
        return True
    if country in eligibility.countries:
        return True
    return not eligibility.regions.isdisjoint(regions)
