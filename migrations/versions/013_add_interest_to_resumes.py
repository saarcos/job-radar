"""add the interest to the content of the resume versions

From now on a resume comes with why the user wants the job, for the form that
asks it. The ones already written say nothing of it.

Revision ID: 013
Revises: 012
Create Date: 2026-12-26 20:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "013"
down_revision: str | Sequence[str] | None = "012"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade data."""
    # In this order, one that already has it keeps it.
    op.execute(
        """
        UPDATE resume_versions
        SET content_json = '{"interest": ""}'::jsonb || content_json
        """
    )


def downgrade() -> None:
    """Nothing to undo: before this, the interest was not read."""
