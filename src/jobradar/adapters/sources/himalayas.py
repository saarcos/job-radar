import logging
import time
from collections.abc import Iterable, Sequence
from datetime import UTC, datetime
from typing import Any

import httpx2

from jobradar.domain.entities import JobData, RawJob, Seniority
from jobradar.domain.html_text import to_markdown
from jobradar.domain.language import detect
from jobradar.domain.places import default_places
from jobradar.domain.region import WORLDWIDE, Eligibility

logger = logging.getLogger(__name__)

_SEARCH_URL = "https://himalayas.app/jobs/api/search"
_TIMEOUT_SECONDS = 20.0

# Pages of 20. On 2026-12-26 the longest search, for one Latin American country,
# had 25; without that filter it would have 250.
_MAX_PAGES = 40

# Without a key they took some 70 requests a minute on 2026-12-26, and then
# answered 429 with the seconds left in Retry-After.
_DEFAULT_WAIT_SECONDS = 60
# How long to wait is their word, and no other sync can run meanwhile.
_MAX_WAIT_SECONDS = 120

# excerpt repeats the start of the description, and the logo is not shown.
_DROPPED = frozenset({"excerpt", "companyLogo"})

_SENIORITIES: dict[str, Seniority] = {
    "Entry-level": "junior",
    "Mid-level": "semi_senior",
    "Senior": "senior",
    "Manager": "expert",
    "Director": "expert",
    "Executive": "expert",
}

# The names of the 249 seen on 2026-12-26 that places.toml writes in another way.
_OTHER_NAMES = {
    "Bonaire, Sint Eustatius and Saba": "BQ",
    "Brunei Darussalam": "BN",
    "Congo, The Democratic Republic of the": "CD",
    "Falkland Islands (Malvinas)": "FK",
    "Heard Island and McDonald Islands": "HM",
    "Holy See (Vatican City State)": "VA",
    # Not in ISO 3166-1: the code in common use.
    "Kosovo": "XK",
    "Lao People's Democratic Republic": "LA",
    "Micronesia, Federated States of": "FM",
    "Palestine, State of": "PS",
    "Pitcairn": "PN",
    "Russian Federation": "RU",
    "Saint Barthélemy": "BL",
    "Saint Helena, Ascension and Tristan da Cunha": "SH",
    "Saint Martin (French part)": "MF",
    "Saint Pierre and Miquelon": "PM",
    "Sint Maarten (Dutch part)": "SX",
    "South Georgia and the South Sandwich Islands": "GS",
    "Svalbard and Jan Mayen": "SJ",
    "Syrian Arab Republic": "SY",
    "Turks and Caicos Islands": "TC",
    "United States Minor Outlying Islands": "UM",
    "Virgin Islands, British": "VG",
    "Virgin Islands, U.S.": "VI",
    "Wallis and Futuna": "WF",
}

# More than these do not fit in a line of the list of postings.
_MAX_COUNTRIES_NAMED = 3


class HimalayasSource:
    slug = "himalayas"
    site = "https://himalayas.app/"
    # A search matches the whole posting, so the first two bring most of what the
    # others would.
    DEFAULT_SEARCHES = (
        "software engineer",
        "developer",
        "qa engineer",
        "devops engineer",
        "data engineer",
    )

    def __init__(
        self,
        country: str | None,
        searches: Sequence[str] = DEFAULT_SEARCHES,
        transport: httpx2.BaseTransport | None = None,
    ) -> None:
        """
        Args:
            country: Where applicants live, as an ISO 3166-1 alpha-2 code: the
                whole site has over 100,000 postings. With None, only those open
                to the whole world.
            searches: What to search for.
            transport: What answers the requests, for the tests.
        """
        self.country = country
        self.searches = searches
        self._transport = transport

    # A search that fails fails the whole fetch: with some postings missing,
    # absence means nothing, and the failed sync run closes nothing.
    def fetch(self) -> list[RawJob]:
        with httpx2.Client(
            transport=self._transport, timeout=_TIMEOUT_SECONDS
        ) as client:
            raws = [
                raw
                for search in self.searches
                for raw in self._fetch_search(client, search)
            ]
        return _first_per_id(raws)

    def _fetch_search(self, client: httpx2.Client, search: str) -> list[RawJob]:
        place = {"country": self.country} if self.country else {"worldwide": "true"}
        raws: list[RawJob] = []
        for page in range(1, _MAX_PAGES + 1):
            params = {
                "q": search,
                **place,
                "ai_training": "hide",
                "sort": "recent",
                "page": str(page),
            }
            items = _get(client, params)["jobs"]
            # The only sign of the end: a page can be short before it, and
            # totalCount is an estimate.
            if not items:
                break
            raws.extend(_raw_job(item) for item in items)
        else:
            # Not an error, but the sync would read every posting left out as
            # no longer listed, and close it.
            logger.warning(
                "himalayas: %r has more than %d pages; the rest was not fetched",
                search,
                _MAX_PAGES,
            )
        return raws

    def to_job(self, raw: RawJob) -> JobData:
        payload = raw.payload
        # Indexed on purpose: a posting without one of these means the API
        # changed, and the KeyError fails the sync run, which then closes nothing.
        title = payload["title"].strip()
        description_md = to_markdown(payload["description"])
        countries = payload["locationRestrictions"]
        return JobData(
            company=payload["companyName"].strip(),
            title=title,
            url=raw.url,
            description_md=description_md,
            region_hint=_region_hint(countries),
            eligibility=_eligibility(raw.external_id, countries),
            # Every posting of the site is remote, and none says more.
            remote_modality=None,
            salary_raw=_salary_raw(payload),
            # The last update: the first publication is not given.
            posted_at=datetime.fromtimestamp(payload["pubDate"], tz=UTC),
            # Not expiryDate, which stays in the payload: it is the latest the
            # posting can run, up to 60 days, and their documentation says that it
            # can close before. A future date here would keep it open; without
            # one, absence closes it.
            expires_at=None,
            language=detect(title, description_md),
            seniority_hint=_seniority_hint(raw.external_id, payload["seniority"]),
            applications_count=None,
            source_slug=self.slug,
        )


# Once more, and not until it works: after the wait they ask for, another 429
# means something else, and fails the run.
def _get(client: httpx2.Client, params: dict[str, str]) -> dict[str, Any]:
    response = client.get(_SEARCH_URL, params=params)
    if response.status_code == httpx2.codes.TOO_MANY_REQUESTS:
        wait = int(response.headers.get("Retry-After", _DEFAULT_WAIT_SECONDS))
        if wait <= _MAX_WAIT_SECONDS:
            time.sleep(wait)
            response = client.get(_SEARCH_URL, params=params)
    response.raise_for_status()
    body: dict[str, Any] = response.json()
    return body


# applicationLink unchanged, as their terms ask: it opens the posting on their
# site, which sends the applicant on to the company.
def _raw_job(item: dict[str, Any]) -> RawJob:
    return RawJob(
        external_id=item["guid"],
        url=item["applicationLink"],
        payload={name: value for name, value in item.items() if name not in _DROPPED},
    )


# Most postings come in several searches, and one can move to the next page
# between two requests.
def _first_per_id(raws: Iterable[RawJob]) -> list[RawJob]:
    first: dict[str, RawJob] = {}
    for raw in raws:
        first.setdefault(raw.external_id, raw)
    return list(first.values())


# No countries means anywhere, as their documentation says.
def _region_hint(countries: Sequence[str]) -> str:
    if not countries:
        return "Worldwide"
    if len(countries) > _MAX_COUNTRIES_NAMED:
        return f"{len(countries)} countries"
    return ", ".join(countries)


def _eligibility(external_id: str, countries: Sequence[str]) -> Eligibility | None:
    if not countries:
        return WORLDWIDE
    codes = {name: _country_code(name) for name in countries}
    unknown = [name for name, code in codes.items() if code is None]
    if unknown:
        # Unknown, not partial: a list without the unknown country would hide
        # the posting from whoever lives there.
        logger.warning("himalayas: %s has unknown countries %r", external_id, unknown)
        return None
    return Eligibility(countries=frozenset(code for code in codes.values() if code))


def _country_code(name: str) -> str | None:
    return _OTHER_NAMES.get(name) or default_places().country_named(name)


# "1200-1500 USD monthly". The currency is null when there is no salary.
def _salary_raw(payload: dict[str, Any]) -> str | None:
    bounds = [payload["minSalary"], payload["maxSalary"]]
    amounts = dict.fromkeys(str(bound) for bound in bounds if bound is not None)
    if not amounts:
        return None
    unit = (payload["currency"], payload["salaryPeriod"])
    return " ".join(["-".join(amounts), *filter(None, unit)])


# A posting for several levels has no single one, and None shows it to every
# profile. An unknown one is kept as it came, which does the same.
def _seniority_hint(external_id: str, levels: Sequence[str]) -> str | None:
    if len(levels) != 1:
        return None
    level = levels[0]
    if level not in _SENIORITIES:
        logger.warning("himalayas: %s has an unknown seniority %r", external_id, level)
    return _SENIORITIES.get(level, level)
