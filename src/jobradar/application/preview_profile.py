"""How many postings a search profile would show, before it is saved."""

from collections.abc import Mapping
from dataclasses import dataclass, replace
from datetime import UTC, datetime
from typing import Any

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SearchProfileRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.posting_queries import open_postings
from jobradar.adapters.persistence.repositories.search_profiles import (
    to_search_profile,
)
from jobradar.domain import prefilter
from jobradar.domain.match import TechOnFile
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.weak_match import is_weak


@dataclass(frozen=True)
class Preview:
    """What a profile would show, out of what there is.

    Attributes:
        matching: The postings the list would show with it.
        total: Those it would show with the same days and sources and no
            other filter. Neither counts what is dismissed or applied to.
    """

    matching: int
    total: int


def preview_profile(session: Session, filters: Mapping[str, Any]) -> Preview:
    """Count what a profile with these filters would show, as list_jobs does.

    Args:
        filters: Every column of a profile that filters, as the API checked
            them. The row is only read, and never added to the session: it
            gives the same filters a stored profile would.
    """
    row = SearchProfileRow(**filters)
    profile = to_search_profile(row)
    everything = replace(
        profile,
        include_keywords=(),
        exclude_keywords=(),
        exclude_seniority=(),
        seniority_levels=(),
        languages=(),
        country=None,
        regions=frozenset(),
        beginner_keywords=(),
        min_tech_match=None,
    )
    on_file = TechOnFile(load_facts(session), default_vocabulary())
    now = datetime.now(UTC)
    candidates = open_postings(
        session,
        now=now,
        max_age_days=profile.max_age_days,
        source_slugs=row.source_slugs,
        status=None,
    )
    stored = (candidate.stored for candidate in candidates)
    shown = [one for one in stored if prefilter.matches(one, everything, now)]
    return Preview(
        matching=sum(
            prefilter.matches(posting, profile, now)
            and not is_weak(posting, profile, on_file)
            for posting in shown
        ),
        total=len(shown),
    )
