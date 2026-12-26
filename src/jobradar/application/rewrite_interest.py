"""Writing again only why the user wants the job of a resume."""

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.posting_queries import get_posting
from jobradar.adapters.persistence.repositories.resume_versions import (
    resume_lock,
    save_content,
)
from jobradar.application.ask_model import ask_model
from jobradar.application.errors import ConflictError
from jobradar.application.interest_prompt import SYSTEM, user_message
from jobradar.application.resumes import (
    ResumeVersion,
    checked,
    stored_content,
    stored_facts,
    version_to_change,
    whole,
)
from jobradar.domain.interest import Interest
from jobradar.ports.llm import LLMClient
from jobradar.ports.renderer import ResumeRenderer


def rewrite_interest(
    session: Session,
    llm: LLMClient,
    renderer: ResumeRenderer,
    version_id: int,
    reason: str | None = None,
) -> ResumeVersion:
    """A generated resume with why the user wants the job written again.

    It is still the same version, and the rest of it stays as it is, with what
    is saved while the model writes. What the call cost is committed first,
    also when it fails.

    Args:
        reason: Why the user wants the job, in their own words.

    Raises:
        NotFoundError: No version has this id.
        ConflictError: It was sent with an application, before or while the
            model wrote, or the user changed this text meanwhile. Or its posting
            has no description, or a model is already writing for that posting.
        LLMError: The model gave no usable answer.
    """
    version = version_to_change(session, version_id)
    posting_id = version.job_posting_id
    posting = None if posting_id is None else get_posting(session, posting_id)
    if posting is None or not posting.description_md:
        raise ConflictError("the posting has no description to write this from")

    replaced = stored_content(version).interest
    message = user_message(
        stored_facts(version),
        version.language,
        title=posting.title,
        company=posting.company,
        description=posting.description_md,
        current=replaced,
        reason=reason,
    )
    with resume_lock(session, posting.id) as acquired:
        if not acquired:
            raise ConflictError("a resume for this posting is already being written")
        result = ask_model(
            session,
            llm,
            task="interest",
            system=SYSTEM,
            user=message,
            schema=Interest,
            job_posting_id=posting.id,
        )

    # Read again: it may have been edited or sent since.
    version = version_to_change(session, version_id)
    content = stored_content(version)
    if content.interest != replaced:
        raise ConflictError(
            "you changed this text while the model wrote another: yours was kept"
        )
    content = content.model_copy(update={"interest": result.value.text})
    report = checked(session, version, content, stored_facts(version))
    save_content(session, version, content, report)
    session.commit()
    return whole(session, renderer, version)
