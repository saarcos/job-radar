from contextlib import AbstractContextManager

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.locks import try_lock
from jobradar.adapters.persistence.models import PostingSummaryRow
from jobradar.domain.summary import PostingSummary, text_digest

# As _RESUME_LOCKS does for the resumes.
_SUMMARY_LOCKS = 7_265_003


def summary_lock(session: Session, job_posting_id: int) -> AbstractContextManager[bool]:
    """Hold the lock to summarize a posting; it gives False if it was taken."""
    return try_lock(session, _SUMMARY_LOCKS, job_posting_id)


def current_summary(
    session: Session, job_posting_id: int, description: str
) -> PostingSummaryRow | None:
    """The summary of a posting; None if there is none, or if it is of another text.

    Args:
        description: The text that the posting has now.
    """
    row = PostingSummaryRow
    query = select(row).where(
        row.job_posting_id == job_posting_id,
        row.text_sha256 == text_digest(description),
    )
    return session.scalar(query)


def save_summary(
    session: Session,
    job_posting_id: int,
    description: str,
    summary: PostingSummary,
    *,
    model: str,
    prompt_version: str,
) -> PostingSummaryRow:
    """Store the summary of a posting in place of the one it had.

    Does not commit.

    Args:
        description: The text that the model read.
    """
    values = {
        "work": summary.work,
        "requirements": summary.requirements,
        "conditions": summary.conditions,
        "model": model,
        "prompt_version": prompt_version,
        "text_sha256": text_digest(description),
        "created_at": func.now(),
    }
    query = (
        insert(PostingSummaryRow)
        .values(job_posting_id=job_posting_id, **values)
        .on_conflict_do_update(index_elements=["job_posting_id"], set_=values)
        .returning(PostingSummaryRow)
    )
    return session.scalars(query, execution_options={"populate_existing": True}).one()
