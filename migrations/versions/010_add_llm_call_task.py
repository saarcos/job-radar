"""add the task of an llm call

What each call was for, so that a cheap task does not lower the average of an
expensive one. Until now only two tasks called a model: adapting a resume, which
is always for a posting, and importing the first one, which is for none.

Revision ID: 010
Revises: 009
Create Date: 2026-12-25 23:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "010"
down_revision: str | Sequence[str] | None = "009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column("llm_calls", sa.Column("task", sa.Text(), nullable=True))
    op.execute(
        """
        UPDATE llm_calls
           SET task = CASE WHEN job_posting_id IS NULL THEN 'import' ELSE 'resume' END
        """
    )
    op.alter_column("llm_calls", "task", nullable=False)
    op.create_check_constraint(
        op.f("ck_llm_calls_task"),
        "llm_calls",
        "task IN ('resume', 'import', 'summary')",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_column("llm_calls", "task")
