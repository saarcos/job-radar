"""stop checking we work remotely, which charges to apply

Revision ID: 016
Revises: 015
Create Date: 2026-12-26 19:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "016"
down_revision: str | Sequence[str] | None = "015"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # The last priority, so that a posting listed elsewhere too offers first the
    # link where applying is free.
    op.execute(
        """
        UPDATE sources SET enabled = false, priority = 5
         WHERE slug = 'weworkremotely'
        """
    )
    # No sync will see them again, so none could close them. Those with a resume
    # stay: the user is working on them, and may apply on the company's own site.
    op.execute(
        """
        UPDATE job_postings SET is_open = false, closed_at = now()
         WHERE is_open
           AND 'weworkremotely' = ALL (
                   SELECT sources.slug
                     FROM job_posting_sources
                     JOIN sources ON sources.id = job_posting_sources.source_id
                    WHERE job_posting_id = job_postings.id
               )
           AND EXISTS (
                   SELECT FROM job_posting_sources
                    WHERE job_posting_id = job_postings.id
               )
           AND NOT EXISTS (
                   SELECT FROM resume_versions
                    WHERE job_posting_id = job_postings.id
               )
        """
    )


def downgrade() -> None:
    """Downgrade schema."""
    # The postings stay closed: the next sync reopens those still listed.
    op.execute(
        """
        UPDATE sources SET enabled = true, priority = 1
         WHERE slug = 'weworkremotely'
        """
    )
