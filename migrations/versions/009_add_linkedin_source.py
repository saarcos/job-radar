"""add the linkedin source

The postings the user sends by hand from LinkedIn need a row of sources for
their sightings. It is disabled: enabled means that a sync fetches from it, and
none does. The lowest priority, though no merge reads it: a posting that another
source lists keeps what that source says.

Revision ID: 009
Revises: 008
Create Date: 2026-12-21 10:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "009"
down_revision: str | Sequence[str] | None = "008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.execute(
        """
        INSERT INTO sources (slug, name, enabled, priority) VALUES
            ('linkedin', 'LinkedIn', false, 3)
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # The sightings go first, as they point to the source. A posting left with
    # none is closed by the next sync, like any other.
    op.execute(
        """
        DELETE FROM job_posting_sources
         WHERE source_id = (SELECT id FROM sources WHERE slug = 'linkedin')
        """
    )
    op.execute("DELETE FROM sources WHERE slug = 'linkedin'")
