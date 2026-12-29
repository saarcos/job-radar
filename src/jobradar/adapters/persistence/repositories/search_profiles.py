from collections.abc import Iterable

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import SearchProfileRow, SourceRow
from jobradar.domain.entities import SearchProfile


def all_profiles(session: Session) -> list[SearchProfileRow]:
    return list(session.scalars(select(SearchProfileRow).order_by(SearchProfileRow.id)))


def get_profile(session: Session, profile_id: int) -> SearchProfileRow | None:
    return session.get(SearchProfileRow, profile_id)


def default_profile(session: Session) -> SearchProfileRow | None:
    return session.scalar(select(SearchProfileRow).where(SearchProfileRow.is_default))


def unset_default(session: Session) -> None:
    """Leave no default profile, so that another one can become it.

    A statement and not an attribute change: it has to reach Postgres before
    the new default does, since the unique index allows a single one at any
    moment, and the ORM orders pending changes by id.
    """
    session.execute(
        update(SearchProfileRow)
        .where(SearchProfileRow.is_default)
        .values(is_default=False)
    )


def unknown_sources(session: Session, slugs: Iterable[str]) -> list[str]:
    """The slugs that are no row of sources, sorted."""
    return sorted(set(slugs) - set(session.scalars(select(SourceRow.slug))))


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
        beginner_keywords=tuple(row.beginner_keywords),
        min_tech_match=row.min_tech_match,
    )
