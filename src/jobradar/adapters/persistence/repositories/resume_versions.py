from contextlib import AbstractContextManager
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.locks import try_lock
from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.domain.language import Language

# Names these locks among the advisory locks of this database, as _SYNC_LOCK
# does its own. The posting tells one from another.
_RESUME_LOCKS = 7_265_002


def resume_lock(session: Session, job_posting_id: int) -> AbstractContextManager[bool]:
    """Hold the lock to write a resume for a posting; it gives False if it was taken."""
    return try_lock(session, _RESUME_LOCKS, job_posting_id)


def get_version(session: Session, version_id: int) -> ResumeVersionRow | None:
    return session.get(ResumeVersionRow, version_id)


def lock_version(session: Session, version_id: int) -> ResumeVersionRow | None:
    """A version to change, that no one else changes until the session commits."""
    return session.get(ResumeVersionRow, version_id, with_for_update=True)


def latest_version(
    session: Session, job_posting_id: int, language: Language
) -> ResumeVersionRow | None:
    """The current resume for a posting in a language; None if there is none."""
    query = (
        select(ResumeVersionRow)
        .where(
            ResumeVersionRow.job_posting_id == job_posting_id,
            ResumeVersionRow.language == language,
        )
        .order_by(ResumeVersionRow.id.desc())
        .limit(1)
    )
    return session.scalar(query)


def versions_of(session: Session, job_posting_id: int) -> list[ResumeVersionRow]:
    """Every resume for a posting, in every language, the newest first."""
    query = (
        select(ResumeVersionRow)
        .where(ResumeVersionRow.job_posting_id == job_posting_id)
        .order_by(ResumeVersionRow.id.desc())
    )
    return list(session.scalars(query))


def save_edit(
    session: Session,
    version: ResumeVersionRow,
    content_json: dict[str, Any],
    facts_json: dict[str, Any],
    validation_json: dict[str, Any],
) -> None:
    """Replace what a version says with what the user wrote, and mark it as edited."""
    version.content_json = content_json
    version.facts_json = facts_json
    version.validation_json = validation_json
    version.edited_at = func.now()
    session.flush()
