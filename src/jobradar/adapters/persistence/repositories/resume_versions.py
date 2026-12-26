from contextlib import AbstractContextManager
from dataclasses import asdict

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.locks import try_lock
from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.domain.adaptation import AdaptedResume
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.domain.validation import ValidationReport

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


def save_content(
    session: Session,
    version: ResumeVersionRow,
    content: AdaptedResume,
    report: ValidationReport,
) -> None:
    """Replace what a version says with what a model wrote."""
    version.content_json = content.model_dump()
    version.validation_json = asdict(report)
    session.flush()


def save_edit(
    session: Session,
    version: ResumeVersionRow,
    content: AdaptedResume,
    facts: FactsBundle,
    report: ValidationReport,
) -> None:
    """Replace what a version says with what the user wrote, and mark it as edited."""
    version.facts_json = asdict(facts)
    version.edited_at = func.now()
    save_content(session, version, content, report)
