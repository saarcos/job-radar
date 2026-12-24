import html
import logging
from collections.abc import Sequence
from datetime import UTC, datetime
from typing import Any

import httpx2

from jobradar.domain.entities import SENIORITIES, JobData, RawJob
from jobradar.domain.html_text import to_markdown
from jobradar.domain.language import detect
from jobradar.domain.region import WORLDWIDE, Eligibility, Region

logger = logging.getLogger(__name__)

_API = "https://www.getonbrd.com/api/v0"
# A JSON array in the query string. Without it, company, seniority and the
# locations are only references by id.
_EXPAND = '["company","seniority","location_tenants","location_regions"]'
_PER_PAGE = 50
_MAX_PAGES = 10
_TIMEOUT_SECONDS = 10.0

# In reading order. All but projects come with a "<section>_headline".
_SECTIONS = ("projects", "functions", "description", "desirable", "benefits")

# The rest of the embedded company is 2-4 KB of text repeated in every posting
# of that company.
_COMPANY_FIELDS_KEPT = frozenset({"name", "web", "country", "logo"})

# Every location_tenants id seen up to 2026-12-24, with its ISO 3166-1 alpha-2
# code. The names in countries become the same ids: "United States" is
# united_states.
_COUNTRY_CODES = {
    "argentina": "AR",
    "bolivia": "BO",
    "brasil": "BR",
    "chile": "CL",
    "colombia": "CO",
    "costa_rica": "CR",
    "dominican_republic": "DO",
    "ecuador": "EC",
    "el_salvador": "SV",
    "guatemala": "GT",
    "honduras": "HN",
    "mexico": "MX",
    "nicaragua": "NI",
    "panama": "PA",
    "paraguay": "PY",
    "peru": "PE",
    "united_kingdom": "GB",
    "united_states": "US",
    "uruguay": "UY",
    "venezuela": "VE",
}
# Every location_regions id seen up to 2026-12-24.
_REGION_IDS: dict[str, Region] = {
    "central_america": "central_america",
    "europe": "europe",
    "north_america": "north_america",
    "south_america": "south_america",
}


class GetOnBoardSource:
    slug = "getonboard"
    site = "https://www.getonbrd.com/"
    DEFAULT_CATEGORIES = ("programming", "sysadmin-devops-qa", "machine-learning-ai")

    def __init__(self, categories: Sequence[str] = DEFAULT_CATEGORIES) -> None:
        self.categories = categories

    def fetch(self) -> list[RawJob]:
        with httpx2.Client() as client:
            return [
                raw
                for category in self.categories
                for raw in self._fetch_category(client, category)
            ]

    def _fetch_category(self, client: httpx2.Client, category: str) -> list[RawJob]:
        raws: list[RawJob] = []
        for page in range(1, _MAX_PAGES + 1):
            response = client.get(
                f"{_API}/categories/{category}/jobs",
                params={"expand": _EXPAND, "per_page": _PER_PAGE, "page": page},
                timeout=_TIMEOUT_SECONDS,
            )
            response.raise_for_status()
            body = response.json()
            raws.extend(self._parse(body))
            if page >= body["meta"]["total_pages"]:
                break
        else:
            # Not an error, but the sync would read every posting left out as
            # no longer listed, and close it.
            logger.warning(
                "getonboard: %s has more than %d pages; the rest was not fetched",
                category,
                _MAX_PAGES,
            )
        return raws

    def _parse(self, payload: dict[str, Any]) -> list[RawJob]:
        return [
            RawJob(
                external_id=str(item["id"]),
                url=item["links"]["public_url"],
                payload=_without_repeated_company_text(item),
            )
            for item in payload["data"]
        ]

    def to_job(self, raw: RawJob) -> JobData:
        attributes = raw.payload["attributes"]
        # Indexed on purpose: a posting without these means the API changed,
        # and the KeyError fails the sync run, which then closes nothing. The
        # company comes from expand, never from the slug in the URL.
        company = attributes["company"]["data"]["attributes"]["name"]
        title = attributes["title"]
        description_md = _description_md(attributes)
        return JobData(
            company=company,
            title=title,
            url=raw.url,
            description_md=description_md,
            region_hint=_region_hint(attributes),
            eligibility=_eligibility(raw.external_id, attributes),
            remote_modality=attributes.get("remote_modality"),
            salary_raw=_salary_raw(attributes),
            posted_at=_posted_at(attributes),
            # Get on Board publishes no expiry date: absence after a successful
            # run is its only sign that a posting closed.
            expires_at=None,
            # Never the source's `lang`: on 2026-11-08, 27 of the 95 postings
            # declaring "en" were written in Spanish.
            language=detect(title, description_md),
            seniority_hint=_seniority_hint(raw.external_id, attributes),
            applications_count=attributes.get("applications_count"),
            source_slug=self.slug,
        )


# A new dict at every level: the caller's response stays as it was.
def _without_repeated_company_text(item: dict[str, Any]) -> dict[str, Any]:
    attributes = item["attributes"]
    company = attributes["company"]["data"]
    kept = {
        field: value
        for field, value in company["attributes"].items()
        if field in _COMPANY_FIELDS_KEPT
    }
    return {
        **item,
        "attributes": {
            **attributes,
            "company": {"data": {**company, "attributes": kept}},
        },
    }


# Only from the posting's own fields. company.attributes.projects has the same
# name as a section, but it is the text of the company's latest posting.
def _description_md(attributes: dict[str, Any]) -> str | None:
    parts: list[str] = []
    for section in _SECTIONS:
        body = attributes.get(section) or ""
        # The text decides, not the headline: a headline can come without text,
        # and text without a headline.
        if to_markdown(body) is None:
            continue
        headline = (attributes.get(f"{section}_headline") or "").strip()
        if headline:
            parts.append(f"<h2>{html.escape(headline)}</h2>")
        parts.append(body)
    return to_markdown("".join(parts))


# Only from the posting's own fields: company.attributes.country is where the
# company is, not where it hires.
def _region_hint(attributes: dict[str, Any]) -> str | None:
    parts = list(attributes.get("countries") or [])
    zone = attributes.get("remote_zone")
    # Null in every response seen so far, so its type is unverified.
    if isinstance(zone, str) and zone:
        parts.append(zone)
    return ", ".join(parts) or None


class _UnknownLocation(ValueError):
    pass


# From remote_modality, not from countries: countries says "Remote" for every
# remote posting, and remote_zone was null in every one seen.
def _eligibility(external_id: str, attributes: dict[str, Any]) -> Eligibility | None:
    modality = attributes.get("remote_modality")
    if modality == "fully_remote":
        return WORLDWIDE
    if modality == "remote_local":
        # Remote, for residents of the countries and regions it names.
        places = _ids(attributes.get("location_tenants"))
        zones = _ids(attributes.get("location_regions"))
    elif modality in ("hybrid", "no_remote"):
        # At the office: where the office is.
        places = list(attributes.get("countries") or [])
        zones = []
    else:
        return None
    try:
        countries = frozenset(_country_code(place) for place in places)
        regions = frozenset(_region(zone) for zone in zones)
    except _UnknownLocation as unknown:
        # Unknown, not partial: a list without the unknown place would hide
        # the posting from whoever lives there.
        logger.warning(
            "getonboard: %s has an unknown location %r", external_id, unknown.args[0]
        )
        return None
    if not countries and not regions:
        return None
    return Eligibility(regions=regions, countries=countries)


# An entry not expanded is {"id": 3, "type": "location_tenant"}: its numeric
# id is unknown, and so is the eligibility.
def _ids(relationship: dict[str, Any] | None) -> list[Any]:
    return [entry.get("id") for entry in (relationship or {}).get("data") or []]


def _country_code(place: Any) -> str:
    code = None
    if isinstance(place, str):
        code = _COUNTRY_CODES.get(place.strip().lower().replace(" ", "_"))
    if code is None:
        raise _UnknownLocation(place)
    return code


def _region(zone: Any) -> Region:
    region = _REGION_IDS.get(zone) if isinstance(zone, str) else None
    if region is None:
        raise _UnknownLocation(zone)
    return region


# No currency: the API does not state one. A posting worth 2800 here says
# "$2.800.000 CLP" in its text, which fits both USD and thousands of pesos.
def _salary_raw(attributes: dict[str, Any]) -> str | None:
    bounds = (attributes.get("min_salary"), attributes.get("max_salary"))
    return "-".join(str(bound) for bound in bounds if bound is not None) or None


def _posted_at(attributes: dict[str, Any]) -> datetime | None:
    published_at = attributes.get("published_at")
    if published_at is None:
        return None
    return datetime.fromtimestamp(published_at, tz=UTC)


# An unknown one is kept as it came: the prefilter shows it to every profile.
def _seniority_hint(external_id: str, attributes: dict[str, Any]) -> str | None:
    data = (attributes.get("seniority") or {}).get("data") or {}
    hint: str | None = (data.get("attributes") or {}).get("locale_key")
    if hint is not None and hint not in SENIORITIES:
        logger.warning("getonboard: %s has an unknown seniority %r", external_id, hint)
    return hint
