from sqlalchemy import CheckConstraint, Identity, Index, Text, text
from sqlalchemy.dialects.postgresql import ARRAY
from sqlalchemy.orm import Mapped, mapped_column

from jobradar.adapters.persistence.models.base import Base
from jobradar.domain.entities import Seniority
from jobradar.domain.language import Language
from jobradar.domain.region import REGIONS, Region

# The regions a user can belong to, built from domain.region.Region. Not
# 'worldwide': a posting open to anywhere passes every profile anyway.
_REGIONS = ", ".join(f"'{region}'" for region in REGIONS if region != "worldwide")


class SearchProfileRow(Base):
    """A saved set of filters for the posting list.

    The filters run when postings are read (domain/prefilter.py), and nothing
    they decide is stored, so editing a profile takes effect on the next
    query. An empty list turns its rule off; it never means that nothing
    passes.

    Attributes:
        id: Surrogate key.
        name: Display name.
        include_keywords: A posting must mention at least one of them in its
            title or description.
        exclude_keywords: A posting whose title mentions any of them is left
            out.
        exclude_seniority: A posting whose title mentions any of them is left
            out.
        seniority_levels: Accepted values of job_postings.seniority_hint, as
            values of domain.entities.Seniority; a posting without one is kept.
        languages: Accepted posting languages ('es', 'en'); None or empty
            accepts any.
        max_age_days: A posting without an expiry date published longer ago
            than this is left out.
        source_slugs: Only postings from these sources, by sources.slug; None
            means every source. Plain text: an array cannot have a foreign key.
            Applied in SQL when postings are listed, not by the prefilter.
        country: Where the user lives, as an ISO 3166-1 alpha-2 code ('EC');
            None if the profile does not say.
        regions: The regions the user belongs to, as values of
            domain.region.Region. A country does not imply its regions: the
            profile lists them.
        beginner_keywords: A posting whose title mentions any of them is listed
            apart unless it takes beginners (domain/weak_match.py).
        min_tech_match: Of the technologies a posting names, the percentage that
            must be in the user's facts for it not to be listed apart too; None
            turns the rule off.
        is_default: Whether this is the profile used when none is chosen.
    """

    __tablename__ = "search_profiles"
    __table_args__ = (
        # At most one default profile. Partial: rows with is_default = false
        # are not in the index, so any number of them can exist.
        Index(None, "is_default", unique=True, postgresql_where=text("is_default")),
        CheckConstraint("country ~ '^[A-Z]{2}$'", name="country"),
        CheckConstraint(f"regions <@ ARRAY[{_REGIONS}]", name="regions"),
        CheckConstraint("min_tech_match BETWEEN 1 AND 100", name="min_tech_match"),
    )

    id: Mapped[int] = mapped_column(Identity(), primary_key=True)
    name: Mapped[str]
    include_keywords: Mapped[list[str]]
    exclude_keywords: Mapped[list[str]]
    exclude_seniority: Mapped[list[str]]
    # Seniority, Language and Region for mypy, text for Postgres: see
    # JobPostingRow.language.
    seniority_levels: Mapped[list[Seniority]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'")
    )
    languages: Mapped[list[Language] | None] = mapped_column(ARRAY(Text))
    max_age_days: Mapped[int] = mapped_column(server_default=text("60"))
    source_slugs: Mapped[list[str] | None]
    country: Mapped[str | None]
    regions: Mapped[list[Region]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'")
    )
    beginner_keywords: Mapped[list[str]] = mapped_column(
        ARRAY(Text), server_default=text("'{}'")
    )
    min_tech_match: Mapped[int | None]
    is_default: Mapped[bool] = mapped_column(server_default=text("false"))
