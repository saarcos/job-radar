"""The postings the user sends from LinkedIn with the browser extension.

Not a JobSource, and not in sources_for(): nothing here asks LinkedIn for anything.
The extension reads the posting the user has open, and this maps what it read.
"""

from typing import Any

from jobradar.domain.entities import JobData, RawJob
from jobradar.domain.html_text import to_markdown
from jobradar.domain.language import detect

SLUG = "linkedin"
SITE = "https://www.linkedin.com/jobs/view/"


def raw_job(job_id: str, posting: dict[str, Any]) -> RawJob:
    """The posting as it was read.

    Args:
        job_id: LinkedIn's id, only digits: the link is made from it, so what
            the extension sends cannot lead anywhere else.
        posting: title, company, location, workplace_type and
            description_html; the location and the workplace type can be None.
    """
    return RawJob(external_id=job_id, url=f"{SITE}{job_id}/", payload=posting)


def to_job(raw: RawJob) -> JobData:
    payload = raw.payload
    description_md = to_markdown(payload["description_html"])
    return JobData(
        company=payload["company"],
        title=payload["title"],
        url=raw.url,
        description_md=description_md,
        region_hint=payload["location"] or None,
        # The location is where the job is posted, not who can apply.
        eligibility=None,
        remote_modality=payload["workplace_type"] or None,
        # The page says "3 days ago" and "Over 100 applicants": not a date nor
        # a number. The other two it does not always say.
        posted_at=None,
        applications_count=None,
        salary_raw=None,
        seniority_hint=None,
        expires_at=None,
        language=detect(payload["title"], description_md),
        source_slug=SLUG,
    )
