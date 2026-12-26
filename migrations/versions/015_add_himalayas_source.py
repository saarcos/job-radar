"""add the himalayas source

The lowest priority: a posting that another source lists too keeps what that
source says.

Revision ID: 015
Revises: 014
Create Date: 2026-12-26 18:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "015"
down_revision: str | Sequence[str] | None = "014"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        """
        INSERT INTO sources (slug, name, enabled, priority) VALUES
            ('himalayas', 'Himalayas', true, 4)
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # What points to the source goes first. A posting left with no sighting is
    # closed by the next sync, like any other.
    for table in ("job_posting_sources", "sync_runs"):
        op.execute(
            f"""
            DELETE FROM {table}
             WHERE source_id = (SELECT id FROM sources WHERE slug = 'himalayas')
            """
        )
    op.execute("DELETE FROM sources WHERE slug = 'himalayas'")
