"""Asking a model, and recording what it cost."""

from pydantic import BaseModel
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.ports.llm import LLMClient, LLMError, LLMResult, LLMTask


def ask_model[T: BaseModel](
    session: Session,
    llm: LLMClient,
    *,
    task: LLMTask,
    system: str,
    user: str,
    schema: type[T],
    job_posting_id: int | None = None,
) -> LLMResult[T]:
    """Ask once and commit what the call cost, also when it fails.

    Whatever the session had not committed is lost: a call takes some 20
    seconds and, like a sync, which fetches before it writes, it is made with
    no transaction open.

    Args:
        task: What the call is for.
        job_posting_id: The posting it is for; None if it is for none.

    Raises:
        LLMError: The model gave no usable answer.
    """
    session.rollback()
    try:
        result = llm.complete_structured(system=system, user=user, schema=schema)
    except LLMError as error:
        add_calls(session, task, job_posting_id, error.usage, error=str(error))
        session.commit()
        raise
    add_calls(session, task, job_posting_id, result.usage)
    session.commit()
    return result
