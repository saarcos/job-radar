"""The job pages that companies have on Ashby.

https://developers.ashbyhq.com/docs/public-job-posting-api: public, and with no key.
"""

from collections.abc import Mapping
from datetime import datetime
from typing import Any

import httpx2

from jobradar.adapters.sources.company_boards import (
    PLACES,
    companies_on,
    eligibility_of,
    fetch_boards,
    is_software,
    region_hint,
    with_places,
)
from jobradar.domain.entities import JobData, RawJob
from jobradar.domain.html_text import to_markdown
from jobradar.domain.language import detect

_API = "https://api.ashbyhq.com/posting-api/job-board"

# The description again, with no format.
_DROPPED = frozenset({"descriptionPlain"})

# In the words that the other sources use.
_MODALITIES = {"Remote": "fully_remote", "Hybrid": "hybrid", "OnSite": "no_remote"}


class AshbySource:
    slug = "ashby"
    site = "https://jobs.ashbyhq.com/"

    def __init__(
        self,
        companies: Mapping[str, str] | None = None,
        transport: httpx2.BaseTransport | None = None,
    ) -> None:
        """
        Args:
            companies: The names of the companies to read, by board; None reads
                those of companies.toml.
            transport: What answers the requests, for the tests.
        """
        self.companies = companies_on(self.slug) if companies is None else companies
        self._transport = transport

    def fetch(self) -> list[RawJob]:
        return fetch_boards(
            self.companies,
            lambda board: f"{_API}/{board}?includeCompensation=true",
            self._read,
            self._transport,
        )

    def _read(self, board: str, body: dict[str, Any]) -> list[RawJob]:
        items = [
            {name: value for name, value in item.items() if name not in _DROPPED}
            for item in body["jobs"]
            # One that is not listed is only for whoever was sent its link.
            if item["isListed"] and is_software(item["title"])
        ]
        return [
            RawJob(
                external_id=item["id"],
                url=item["jobUrl"],
                payload={**item, "company": self.companies[board]},
            )
            for item in with_places(items, _places)
        ]

    def to_job(self, raw: RawJob) -> JobData:
        payload = raw.payload
        # Indexed on purpose, as in the other sources: a KeyError fails the sync
        # run, which then closes nothing.
        title = payload["title"].strip()
        description_md = to_markdown(payload["descriptionHtml"])
        modality = payload["workplaceType"]
        return JobData(
            company=payload["company"],
            title=title,
            url=raw.url,
            description_md=description_md,
            region_hint=region_hint(payload[PLACES]),
            eligibility=eligibility_of(payload[PLACES]),
            remote_modality=_MODALITIES.get(modality, modality),
            salary_raw=(payload.get("compensation") or {}).get(
                "compensationTierSummary"
            ),
            posted_at=datetime.fromisoformat(payload["publishedAt"]),
            expires_at=None,
            language=detect(title, description_md),
            seniority_hint=None,
            applications_count=None,
            source_slug=self.slug,
        )


def _places(item: dict[str, Any]) -> list[str]:
    return [_place(item), *map(_place, item["secondaryLocations"])]


# 'Toronto' alone says less than its address. One with a region, as 'Remote, EMEA',
# may have the address of an office.
def _place(location: dict[str, Any]) -> str:
    name = (location["location"] or "").strip()
    address = (location.get("address") or {}).get("postalAddress") or {}
    country = (address.get("addressCountry") or "").strip()
    known = eligibility_of([name])
    if not country or (known is not None and (known.regions or known.countries)):
        return name
    return ", ".join(filter(None, [name, country]))
