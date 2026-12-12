"""add eligibility and profile location

Where applicants may be, on job_postings: eligible_regions and
eligible_countries, mapped by each adapter from its source's own fields, both
NULL when the source says nothing the adapter knows. On search_profiles, where
the user is (country, regions) and the seniority values the profile accepts.

The seeded default profile becomes neutral, with every filter that depends on
the user turned off: whoever clones the repo sees every open posting until
they write their own filters (IMPLEMENTATION.md §6). max_age_days defaults to
60 instead of 30.

Revision ID: 004
Revises: 003
Create Date: 2026-12-11 19:05:12.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "004"
down_revision: str | Sequence[str] | None = "003"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

# The values of domain.region.Region on 2026-12-11, written out: a migration
# must keep doing what it did when the code changes.
_POSTING_REGIONS = (
    "ARRAY['worldwide', 'americas', 'north_america', 'latam', 'central_america',"
    " 'south_america', 'europe', 'emea', 'asia', 'africa', 'oceania']"
)
_PROFILE_REGIONS = (
    "ARRAY['americas', 'north_america', 'latam', 'central_america',"
    " 'south_america', 'europe', 'emea', 'asia', 'africa', 'oceania']"
)


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "job_postings",
        sa.Column("eligible_regions", postgresql.ARRAY(sa.Text()), nullable=True),
    )
    op.add_column(
        "job_postings",
        sa.Column("eligible_countries", postgresql.ARRAY(sa.Text()), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_job_postings_eligible_regions"),
        "job_postings",
        f"eligible_regions <@ {_POSTING_REGIONS}",
    )
    op.create_check_constraint(
        op.f("ck_job_postings_eligibility"),
        "job_postings",
        "(eligible_regions IS NULL) = (eligible_countries IS NULL)",
    )

    op.add_column(
        "search_profiles",
        sa.Column(
            "seniority_levels",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.add_column("search_profiles", sa.Column("country", sa.Text(), nullable=True))
    op.add_column(
        "search_profiles",
        sa.Column(
            "regions",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.create_check_constraint(
        op.f("ck_search_profiles_country"), "search_profiles", "country ~ '^[A-Z]{2}$'"
    )
    op.create_check_constraint(
        op.f("ck_search_profiles_regions"),
        "search_profiles",
        f"regions <@ {_PROFILE_REGIONS}",
    )
    op.alter_column(
        "search_profiles",
        "max_age_days",
        existing_type=sa.Integer(),
        existing_nullable=False,
        server_default=sa.text("60"),
    )
    # Only the profile 001 seeded, by its name: one already edited is left as
    # it is.
    op.execute(
        """
        UPDATE search_profiles
           SET name = 'All postings',
               include_keywords = '{}',
               exclude_keywords = '{}',
               exclude_seniority = '{}',
               languages = NULL,
               max_age_days = 60,
               source_slugs = NULL
         WHERE is_default AND name = 'Backend / Fullstack'
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # Back to what 001 seeded.
    op.execute(
        """
        UPDATE search_profiles
           SET name = 'Backend / Fullstack',
               include_keywords = ARRAY['python', 'fastapi', 'django', 'flask',
                   'backend', 'node', 'typescript', 'react', 'fullstack',
                   'full-stack'],
               exclude_keywords = ARRAY['sales', 'marketing', 'designer',
                   'recruiter', 'copywriter', 'customer support', 'data entry'],
               exclude_seniority = ARRAY['staff', 'principal', 'director',
                   'head of', 'vp', 'manager', 'architect', 'lead'],
               languages = NULL,
               max_age_days = 30,
               source_slugs = NULL
         WHERE is_default AND name = 'All postings'
        """
    )
    op.alter_column(
        "search_profiles",
        "max_age_days",
        existing_type=sa.Integer(),
        existing_nullable=False,
        server_default=sa.text("30"),
    )
    op.drop_constraint(
        op.f("ck_search_profiles_regions"), "search_profiles", type_="check"
    )
    op.drop_constraint(
        op.f("ck_search_profiles_country"), "search_profiles", type_="check"
    )
    op.drop_column("search_profiles", "regions")
    op.drop_column("search_profiles", "country")
    op.drop_column("search_profiles", "seniority_levels")
    op.drop_constraint(
        op.f("ck_job_postings_eligibility"), "job_postings", type_="check"
    )
    op.drop_constraint(
        op.f("ck_job_postings_eligible_regions"), "job_postings", type_="check"
    )
    op.drop_column("job_postings", "eligible_countries")
    op.drop_column("job_postings", "eligible_regions")
