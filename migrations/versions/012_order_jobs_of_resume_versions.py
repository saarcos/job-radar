"""order the jobs of the resume versions

A resume printed every job in the order of the facts, whatever its content said.
From now on the content decides which jobs are printed and in what order. This
writes in each version what it printed, so that the ones already sent go on
printing the same.

Revision ID: 012
Revises: 011
Create Date: 2026-12-26 12:00:00.000000

"""

from collections.abc import Sequence
from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision: str = "012"
down_revision: str | Sequence[str] | None = "011"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_VERSIONS = sa.table(
    "resume_versions",
    sa.column("id", sa.BigInteger()),
    sa.column("content_json", postgresql.JSONB()),
    sa.column("facts_json", postgresql.JSONB()),
)


def upgrade() -> None:
    """Upgrade data."""
    connection = op.get_bind()
    for version in connection.execute(sa.select(_VERSIONS)).all():
        content = version.content_json
        content["experiences"] = _in_order(
            content["experiences"],
            [job["id"] for job in version.facts_json["experiences"]],
        )
        connection.execute(
            sa.update(_VERSIONS)
            .where(_VERSIONS.c.id == version.id)
            .values(content_json=content)
        )


def downgrade() -> None:
    """Nothing to undo: before this, the order of the content was not read."""


def _in_order(entries: list[dict[str, Any]], ids: list[int]) -> list[dict[str, Any]]:
    """An entry for each job, in the order of the facts, and then what they lack.

    Written here and not imported: a migration does not change with the code.
    """
    place = {job_id: index for index, job_id in enumerate(ids)}
    answered = {entry["id"] for entry in entries}
    missing = [{"id": i, "bullets": []} for i in ids if i not in answered]
    # Stable: of a job listed twice, the first entry is the one printed.
    return sorted(
        [*entries, *missing], key=lambda entry: place.get(entry["id"], len(place))
    )
