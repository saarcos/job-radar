from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SearchProfileRow
from jobradar.domain.entities import SearchProfile


def get_profile(session: Session, profile_id: int) -> SearchProfileRow | None:
    return session.get(SearchProfileRow, profile_id)


def default_profile(session: Session) -> SearchProfileRow | None:
    return session.scalar(select(SearchProfileRow).where(SearchProfileRow.is_default))


def to_search_profile(row: SearchProfileRow) -> SearchProfile:
    """The filters of the row, as the prefilter reads them.

    source_slugs is not one of them: it runs in SQL, in open_postings().
    """
    return SearchProfile(
        include_keywords=tuple(row.include_keywords),
        exclude_keywords=tuple(row.exclude_keywords),
        exclude_seniority=tuple(row.exclude_seniority),
        seniority_levels=tuple(row.seniority_levels),
        languages=tuple(row.languages or ()),
        max_age_days=row.max_age_days,
        country=row.country,
        regions=frozenset(row.regions),
    )
