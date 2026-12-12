from datetime import datetime

from sqlalchemy import BigInteger, CheckConstraint, Identity, Index, Text, func, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.entities import Status
from jobradar.domain.language import Language
from jobradar.domain.region import REGIONS, Region

# Built from domain.region.Region, so the model cannot drift from it; a new
# region then shows up as a difference that needs a migration.
_REGIONS = ", ".join(f"'{region}'" for region in REGIONS)


class JobPostingRow(Base):
    """One real job opening, however many sources list it.

    Sources that list the same opening share this row through canonical_key;
    each of their listings is a JobPostingSourceRow. Postings are never
    deleted: one that no source lists anymore is closed instead.

    Attributes:
        id: Surrogate key.
        canonical_key: normalize.canonical_key(company, title), one per
            opening.
        company: Company name as the source wrote it.
        title: Title as the source wrote it.
        url: Link from the source with the best priority.
        description_md: Description as markdown; None if the source gives
            none.
        region_hint: Where applicants may be, in the source's words ('Anywhere
            in the World', 'US only'); None if the source does not say.
        eligible_regions: Where applicants may be, mapped by the adapter of
            the first source in priority order that says it: values of
            domain.region.Region. None, together with eligible_countries, when
            no source says anything its adapter knows.
        eligible_countries: The countries applicants may be in, as ISO 3166-1
            alpha-2 codes; empty for a posting open to regions only.
        salary_raw: Salary as the source wrote it, not parsed; None if the
            source does not say.
        remote_modality: Remote policy as the source's own value ('no_remote',
            'hybrid'...), not interpreted; None if the source does not say.
        seniority_hint: Seniority as the source's own value ('semi_senior',
            'senior'...), not interpreted; None if the source does not say.
        applications_count: Applicants so far. Only Get on Board publishes it,
            so None means unknown, not zero.
        language: 'es' or 'en', detected from the title and description; None
            if it was not detected.
        posted_at: When the source published it; None if the source does not
            say.
        expires_at: Until when the posting runs, from the first source in
            priority order that declares it, not from the one whose url and
            description won (IMPLEMENTATION.md §0.19). Read by the prefilter
            and the UI; None if no source declares one.
        status: 'new', 'seen' or 'dismissed', set by the user.
        is_open: False once no source lists it anymore.
        closed_at: When it was closed; None while it is open.
        first_seen_at: When a source listed it for the first time.
        last_seen_at: When any source listed it last, shown in the UI. Closing
            never reads it: any source refreshes it, so it says nothing about
            each source. Closing reads JobPostingSourceRow.last_seen_at.
    """

    __tablename__ = "job_postings"
    __table_args__ = (
        CheckConstraint("status IN ('new', 'seen', 'dismissed')", name="status"),
        # The values of domain.language.Language. NULL passes: a CHECK only
        # rejects a row when its condition is false, and NULL IN (...) is NULL.
        CheckConstraint("language IN ('es', 'en')", name="language"),
        CheckConstraint(
            f"eligible_regions <@ ARRAY[{_REGIONS}]", name="eligible_regions"
        ),
        # Unknown is both NULL; a source that says something fills both, even
        # if one of them is empty.
        CheckConstraint(
            "(eligible_regions IS NULL) = (eligible_countries IS NULL)",
            name="eligibility",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, Identity(), primary_key=True)
    canonical_key: Mapped[str] = mapped_column(unique=True)
    company: Mapped[str]
    title: Mapped[str]
    url: Mapped[str]
    description_md: Mapped[str | None]
    region_hint: Mapped[str | None]
    # Region, and Status below: for mypy, text for Postgres, like language.
    eligible_regions: Mapped[list[Region] | None] = mapped_column(ARRAY(Text))
    eligible_countries: Mapped[list[str] | None]
    salary_raw: Mapped[str | None]
    remote_modality: Mapped[str | None]
    seniority_hint: Mapped[str | None]
    applications_count: Mapped[int | None]
    # Language for mypy, text for Postgres: without the explicit Text, a
    # Literal annotation becomes a non-native Enum column, varchar(2).
    # mypy checks reads and attribute assignments, but not constructor
    # keywords nor the dicts given to insert().values(); there, only the
    # CHECK constraint stops a value outside Language.
    language: Mapped[Language | None] = mapped_column(Text)
    posted_at: Mapped[datetime | None]
    expires_at: Mapped[datetime | None]
    status: Mapped[Status] = mapped_column(Text, server_default="new")
    is_open: Mapped[bool] = mapped_column(server_default=text("true"))
    closed_at: Mapped[datetime | None]
    first_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())
    last_seen_at: Mapped[datetime] = mapped_column(server_default=func.now())


# For the posting list: open postings, most recently published first.
# Declared after the class so posted_at.desc() is built from the column, and
# the naming convention includes posted_at in the index name.
Index(None, JobPostingRow.is_open, JobPostingRow.posted_at.desc())
