"""add posting summaries

What a model read in a posting, one row for each. It keeps the digest of the
text it was made from: when the posting changes, its summary no longer counts.

Revision ID: 011
Revises: 010
Create Date: 2026-12-26 10:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "011"
down_revision: str | Sequence[str] | None = "010"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        "posting_summaries",
        sa.Column("job_posting_id", sa.BigInteger(), nullable=False),
        sa.Column("work", sa.Text(), nullable=False),
        sa.Column("requirements", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("conditions", postgresql.ARRAY(sa.Text()), nullable=False),
        sa.Column("model", sa.Text(), nullable=False),
        sa.Column("prompt_version", sa.Text(), nullable=False),
        sa.Column("text_sha256", sa.Text(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["job_posting_id"],
            ["job_postings.id"],
            name=op.f("fk_posting_summaries_job_posting_id_job_postings"),
        ),
        sa.PrimaryKeyConstraint("job_posting_id", name=op.f("pk_posting_summaries")),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_table("posting_summaries")
