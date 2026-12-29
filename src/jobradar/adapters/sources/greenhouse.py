"""The job pages that companies have on Greenhouse.

https://developers.greenhouse.io/job-board.html: public, and with no key.
"""

import html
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

_API = "https://boards-api.greenhouse.io/v1/boards"


class GreenhouseSource:
    slug = "greenhouse"
    site = "https://boards.greenhouse.io/"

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
            lambda board: f"{_API}/{board}/jobs?content=true",
            self._read,
            self._transport,
        )

    def _read(self, board: str, body: dict[str, Any]) -> list[RawJob]:
        items = [item for item in body["jobs"] if is_software(item["title"])]
        return [
            RawJob(
                external_id=f"{board}/{item['id']}",
                # Not absolute_url, which can be on the company's own site: this one
                # leads there too.
                url=f"{self.site}{board}/jobs/{item['id']}",
                payload={**item, "company": self.companies[board]},
            )
            for item in with_places(items, _places)
        ]

    def to_job(self, raw: RawJob) -> JobData:
        payload = raw.payload
        # Indexed on purpose, as in the other sources: a KeyError fails the sync
        # run, which then closes nothing.
        title = payload["title"].strip()
        # Escaped twice: its HTML comes as text.
        description_md = to_markdown(html.unescape(payload["content"]))
        return JobData(
            company=payload["company"],
            title=title,
            url=raw.url,
            description_md=description_md,
            region_hint=region_hint(payload[PLACES]),
            eligibility=eligibility_of(payload[PLACES]),
            remote_modality=None,
            salary_raw=None,
            posted_at=datetime.fromisoformat(payload["first_published"]),
            expires_at=None,
            language=detect(title, description_md),
            seniority_hint=None,
            applications_count=None,
            source_slug=self.slug,
        )


# Some write 'Hybrid' as the location, and the place only in the offices. Not for
# 'Remote', whose office may be only where the team is.
def _places(item: dict[str, Any]) -> list[str]:
    location = ((item["location"] or {}).get("name") or "").strip()
    if eligibility_of([location]) is None and "remote" not in location.casefold():
        offices = [office.get("name") or "" for office in item["offices"]]
        if eligibility_of(offices) is not None:
            return offices
    return [location]
