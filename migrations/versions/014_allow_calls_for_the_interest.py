"""allow the calls that write only the interest

Writing again why the user wants a job is a task of its own: counted as a
resume, it would lower what a resume is said to cost.

Revision ID: 014
Revises: 013
Create Date: 2026-12-26 21:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "014"
down_revision: str | Sequence[str] | None = "013"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    _allow("'resume', 'import', 'summary', 'interest'")


def downgrade() -> None:
    """Downgrade schema."""
    # They were paid: under another name, they still add up to what was spent.
    op.execute("UPDATE llm_calls SET task = 'summary' WHERE task = 'interest'")
    _allow("'resume', 'import', 'summary'")


def _allow(tasks: str) -> None:
    name = op.f("ck_llm_calls_task")
    op.drop_constraint(name, "llm_calls", type_="check")
    op.create_check_constraint(name, "llm_calls", f"task IN ({tasks})")
