"""add the job pages of companies, on greenhouse and ashby

The lowest priorities: where they hire is read from the name of an office, and a
posting that another source lists too keeps what that source says of it.

Revision ID: 017
Revises: 016
Create Date: 2026-12-28 17:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "017"
down_revision: str | Sequence[str] | None = "016"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        """
        INSERT INTO sources (slug, name, enabled, priority) VALUES
            ('greenhouse', 'Greenhouse', true, 6),
            ('ashby', 'Ashby', true, 7)
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # What points to the sources goes first. A posting left with no sighting is
    # closed by the next sync, like any other.
    for table in ("job_posting_sources", "sync_runs"):
        op.execute(
            f"""
            DELETE FROM {table}
             WHERE source_id IN (
                       SELECT id FROM sources WHERE slug IN ('greenhouse', 'ashby')
                   )
            """
        )
    op.execute("DELETE FROM sources WHERE slug IN ('greenhouse', 'ashby')")
