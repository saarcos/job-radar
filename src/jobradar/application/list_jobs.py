from dataclasses import dataclass
from datetime import UTC, datetime
from typing import Literal

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.posting_queries import (
    OpenPosting,
    open_postings,
    postings_of,
    sightings_by_posting,
)
from jobradar.adapters.persistence.repositories.search_profiles import (
    to_search_profile,
)
from jobradar.adapters.sources import linkedin
from jobradar.application.job_detail import Job, place_of
from jobradar.application.search_profiles import chosen_profile
from jobradar.domain import prefilter
from jobradar.domain.entities import SearchProfile, Status
from jobradar.domain.match import TechOnFile
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.weak_match import is_weak
from jobradar.domain.years import years_asked

# What a profile lists apart from what it shows, each in a list of its own.
Apart = Literal["elsewhere", "weak"]


@dataclass(frozen=True)
class JobPage:
    """One page of a list of postings.

    Attributes:
        jobs: The postings of this page.
        total: How many postings the list has, over every page.
    """

    jobs: list[Job]
    total: int


def list_jobs(
    session: Session,
    *,
    profile_id: int | None,
    status: Status | None,
    apart: Apart | None = None,
    page: int,
    size: int,
) -> JobPage:
    """The open postings a search profile shows, the likeliest to take the user first.

    That is by what each says of hiring where the user is; among equals, the most
    recently published goes first.

    SQL makes a coarse cut, the rules run in Python over what is left, and
    only then the page is taken: the total is known only after filtering
    (IMPLEMENTATION.md §6).

    Args:
        profile_id: None uses the default profile.
        status: Only postings with this status. 'dismissed' lists the
            dismissed postings that pass every other rule, wherever they hire
            and weak or not; None lists what the profile shows, which never
            includes them.
        apart: Instead of what the profile shows, 'elsewhere' for what does not
            hire where the user is but may take them, as prefilter.is_elsewhere
            tells, or 'weak' for what weak_match.is_weak tells.
        page: From 1. A page past the end is empty.

    Raises:
        NotFoundError: There is no such profile, or no default one.
    """
    row = chosen_profile(session, profile_id)
    profile = to_search_profile(row)
    now = datetime.now(UTC)
    on_file = TechOnFile(load_facts(session), default_vocabulary())

    def belongs(candidate: OpenPosting) -> bool:
        posting = candidate.stored
        if apart == "elsewhere":
            return prefilter.is_elsewhere(posting, profile, now)
        # One can be dismissed out of any list, and has to be found again.
        if status == "dismissed":
            ignore: tuple[prefilter.Rule, ...] = ("status", "region")
            return prefilter.matches(posting, profile, now, ignore=ignore)
        return prefilter.matches(posting, profile, now) and (
            is_weak(posting, profile, on_file) == (apart == "weak")
        )

    candidates = open_postings(
        session,
        now=now,
        max_age_days=profile.max_age_days,
        source_slugs=row.source_slugs,
        status=status,
    )
    matched = [candidate.row for candidate in candidates if belongs(candidate)]
    # Sorting keeps the order of those that tie: by date, as SQL gives them.
    ranked = sorted(matched, key=lambda posting: _against(posting, profile))
    return _page_of(session, ranked, page, size, profile)


def _against(posting: JobPostingRow, profile: SearchProfile) -> int:
    """How much the posting says against hiring where the user is."""
    place = place_of(posting, profile)
    # Without a mark, nothing tells against it, nor for it.
    if place is None:
        return 1
    return {"open": 0, "check": 2, "no": 3}[place.verdict]


def list_handpicked(
    session: Session, *, status: Status | None, page: int, size: int
) -> JobPage:
    """The postings the user sent from LinkedIn, the last one sent first.

    No profile filters them, nor says where the user is: the user chose each one.

    Args:
        status: Only postings with this status; None means any but the dismissed.
        page: From 1. A page past the end is empty.
    """
    sent = postings_of(session, linkedin.SLUG, status=status)
    return _page_of(session, sent, page, size)


def _page_of(
    session: Session,
    postings: list[JobPostingRow],
    page: int,
    size: int,
    profile: SearchProfile | None = None,
) -> JobPage:
    shown = postings[(page - 1) * size : page * size]
    sightings = sightings_by_posting(session, [posting.id for posting in shown])
    return JobPage(
        jobs=[
            Job(
                posting,
                sightings.get(posting.id, []),
                None if profile is None else place_of(posting, profile),
                years_asked(posting.description_md),
            )
            for posting in shown
        ],
        total=len(postings),
    )
