from dataclasses import dataclass
from datetime import datetime
from typing import Any, Literal, get_args

from jobradar.domain import normalize
from jobradar.domain.language import Language
from jobradar.domain.region import Eligibility, Region

# What the user did with a posting; the CHECK on job_postings.status.
Status = Literal["new", "seen", "dismissed"]

# How an application is going; the CHECK on applications.status.
ApplicationStatus = Literal[
    "applied", "screening", "interview", "rejected", "offer", "ghosted"
]


# Every level Get on Board publishes (its /api/v0/seniorities, on 2026-12-18), from
# the lowest to the highest. No other source publishes one.
Seniority = Literal["no_experience", "junior", "semi_senior", "senior", "expert"]
SENIORITIES: tuple[Seniority, ...] = get_args(Seniority)


@dataclass(frozen=True)
class RawJob:
    """A posting as its source returned it, before any mapping.

    Attributes:
        external_id: The source's own id, as text even if the source sends a
            number.
        url: Link to the posting on the source.
        payload: The posting itself; only JSON-serializable values, because it
            is stored as is.
    """

    external_id: str
    url: str
    payload: dict[str, Any]


@dataclass(frozen=True)
class JobData:
    """A posting mapped to the shape every source shares.

    A field the source does not give is None, never a made-up default: an
    honest None is information, and an invented "worldwide" is a lie the LLM
    later believes.

    Attributes:
        company: Company name as the source wrote it.
        title: Title as the source wrote it.
        url: Link to the posting on the source.
        description_md: Description as markdown.
        region_hint: Where applicants may be, in the source's words.
        eligibility: Where applicants may be, mapped by the adapter from
            the source's own fields; None if they say nothing it knows.
        remote_modality: Remote policy as the source's own value.
        salary_raw: Salary as text, not parsed; no currency unless the source
            states one.
        posted_at: When the source published it, timezone-aware.
        expires_at: Until when the source says this listing runs,
            timezone-aware; None if the source does not say.
        language: Language of the posting.
        seniority_hint: Seniority as the source's own value.
        applications_count: Applicants so far; None means unknown, not zero.
        source_slug: The slug of the source, as in the sources table.
    """

    company: str
    title: str
    url: str
    description_md: str | None
    region_hint: str | None
    eligibility: Eligibility | None
    remote_modality: str | None
    salary_raw: str | None
    posted_at: datetime | None
    expires_at: datetime | None
    language: Language | None
    seniority_hint: str | None
    applications_count: int | None
    source_slug: str

    # Here and not in the adapters: one place computes it, so the key that
    # deduplicates postings cannot differ from one source to another.
    @property
    def canonical_key(self) -> str:
        return normalize.canonical_key(self.company, self.title)


@dataclass(frozen=True)
class SearchProfile:
    """The filters of a saved search, as the prefilter reads them.

    An empty tuple turns its rule off; it never means that nothing passes.

    Attributes:
        include_keywords: A posting must mention one of them in its title or
            description.
        exclude_keywords: A posting whose title mentions any of them is left
            out. Not the description: a developer posting says "you will work
            with the marketing team".
        exclude_seniority: A posting whose title mentions any of them is left
            out.
        seniority_levels: Accepted values of seniority_hint. A posting without
            one, or with one that is not a Seniority, is kept.
        languages: Accepted posting languages.
        max_age_days: A posting without an expiry date published longer ago
            than this is left out.
        country: Where the user lives, as an ISO 3166-1 alpha-2 code; None if
            the profile does not say.
        regions: The regions the user belongs to.
        beginner_keywords: Words of the fields where the user would only start. A
            posting whose title mentions one of them is weak (domain/weak_match.py)
            unless it takes beginners.
        min_tech_match: Of the technologies a posting names, the percentage that must
            be in the user's facts; below it, it is weak too. None turns it off.
    """

    include_keywords: tuple[str, ...]
    exclude_keywords: tuple[str, ...]
    exclude_seniority: tuple[str, ...]
    seniority_levels: tuple[Seniority, ...]
    languages: tuple[Language, ...]
    max_age_days: int
    country: str | None
    regions: frozenset[Region]
    beginner_keywords: tuple[str, ...]
    min_tech_match: int | None


@dataclass(frozen=True)
class StoredPosting:
    """A stored posting, with what the user did with it.

    Attributes:
        id: The posting's id in job_postings.
        company: Company name as the source wrote it.
        title: Title as the source wrote it.
        description_md: Description as markdown.
        posted_at: When the source published it.
        expires_at: Until when the posting runs; None if no source says.
        eligibility: Where applicants may be; None if no source says.
        seniority_hint: Seniority as the source's own value.
        language: Language of the posting; None if it was not detected.
        status: What the user did with it.
        applied: Whether the user has an application for it.
    """

    id: int
    company: str
    title: str
    description_md: str | None
    posted_at: datetime | None
    expires_at: datetime | None
    eligibility: Eligibility | None
    seniority_hint: str | None
    language: Language | None
    status: Status
    applied: bool
