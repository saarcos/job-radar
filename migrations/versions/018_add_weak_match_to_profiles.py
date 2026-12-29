"""add to the search profiles what makes a posting a weak match

Off in every profile, the ones already stored included: the fields where someone
would only start, and how much of their resume is enough, are theirs to say.

Revision ID: 018
Revises: 017
Create Date: 2026-12-29 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "018"
down_revision: str | Sequence[str] | None = "017"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        "search_profiles",
        sa.Column(
            "beginner_keywords",
            postgresql.ARRAY(sa.Text()),
            server_default=sa.text("'{}'"),
            nullable=False,
        ),
    )
    op.add_column(
        "search_profiles", sa.Column("min_tech_match", sa.Integer(), nullable=True)
    )
    op.create_check_constraint(
        op.f("ck_search_profiles_min_tech_match"),
        "search_profiles",
        "min_tech_match BETWEEN 1 AND 100",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        op.f("ck_search_profiles_min_tech_match"), "search_profiles", type_="check"
    )
    op.drop_column("search_profiles", "min_tech_match")
    op.drop_column("search_profiles", "beginner_keywords")
