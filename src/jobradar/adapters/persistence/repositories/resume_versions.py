from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.domain.language import Language


def get_version(session: Session, version_id: int) -> ResumeVersionRow | None:
    return session.get(ResumeVersionRow, version_id)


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
