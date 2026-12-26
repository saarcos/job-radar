"""Summarizing a posting."""

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import PostingSummaryRow
from jobradar.adapters.persistence.repositories.posting_summaries import (
    current_summary,
    save_summary,
    summary_lock,
)
from jobradar.application.ask_model import ask_model
from jobradar.application.errors import ConflictError
from jobradar.application.job_detail import find_posting
from jobradar.application.summary_prompt import PROMPT_VERSION, SYSTEM, user_message
from jobradar.domain.summary import PostingSummary
from jobradar.ports.llm import LLMClient


def summarize_posting(
    session: Session, llm: LLMClient, posting_id: int
) -> PostingSummaryRow:
    """The summary of a posting, asking a model only if there is none of its text.

    What the call cost is committed first, also when it fails.

    Raises:
        NotFoundError: No posting has this id.
        ConflictError: The posting has no description, or another request is
            having it summarized: a model would be paid twice.
        LLMError: The model gave no usable answer.
    """
    posting = find_posting(session, posting_id)
    description = posting.description_md or ""
    if not description.strip():
        raise ConflictError("the posting has no description to summarize")
    with summary_lock(session, posting_id) as acquired:
        # Read with the lock on: the one that another request has just finished
        # is already there.
        current = current_summary(session, posting_id, description)
        if current is not None:
            return current
        if not acquired:
            raise ConflictError("this posting is already being summarized")
        message = user_message(
            title=posting.title, company=posting.company, description=description
        )
        result = ask_model(
            session,
            llm,
            task="summary",
            system=SYSTEM,
            user=message,
            schema=PostingSummary,
            job_posting_id=posting_id,
        )
        # Of the text that was read: a sync may have stored another meanwhile.
        summary = save_summary(
            session,
            posting_id,
            description,
            result.value,
            model=result.model,
            prompt_version=PROMPT_VERSION,
        )
        session.commit()
        return summary
