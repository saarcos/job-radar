"""Adapting the resume to a posting."""

from dataclasses import asdict, dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.adapters.persistence.repositories.posting_queries import get_posting
from jobradar.adapters.persistence.repositories.resume_versions import latest_version
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.application.resume_prompt import PROMPT_VERSION, SYSTEM, user_message
from jobradar.application.resumes import stored_content, stored_facts, stored_report
from jobradar.domain.adaptation import AdaptedResume, printed
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import ValidationReport, validate
from jobradar.ports.llm import LLMClient, LLMError


@dataclass(frozen=True)
class GeneratedResume:
    """A version of the resume for a posting.

    Attributes:
        version: The stored version.
        generated: False if it was already there and no model was called.
        validation: What the validator found when it was generated; None for a
            version from before there was one.
    """

    version: ResumeVersionRow
    generated: bool
    validation: ValidationReport | None


def generate_resume(
    session: Session,
    llm: LLMClient,
    posting_id: int,
    language: Language | None = None,
    regenerate: bool = False,
    note: str | None = None,
) -> GeneratedResume:
    """The resume adapted to a posting, asking a model only if there is none.

    What the call cost is committed first, also when it fails.

    Args:
        language: None for the posting's, or else the language of the facts.
        regenerate: Ask again although there is a version in this language.
        note: What the candidate wants changed, when regenerating. The model
            gets the latest version in this language as it prints, and the
            facts it was written from: saving a job gives its bullets new ids,
            and the version's would no longer be found in the facts there are
            now. The new version keeps those same facts.

    Raises:
        NotFoundError: No posting has this id.
        ConflictError: There is no profile, or the posting has no description.
        LLMError: The model gave no usable answer.
    """
    posting = get_posting(session, posting_id)
    if posting is None:
        raise NotFoundError(f"posting {posting_id} not found")
    facts = load_facts(session)
    if facts.profile is None:
        raise ConflictError("save your profile before generating a resume")
    language = language or posting.language or facts.profile.facts_language
    latest = latest_version(session, posting_id, language)
    if not regenerate and latest is not None:
        return GeneratedResume(latest, False, stored_report(latest))
    if not posting.description_md:
        raise ConflictError("the posting has no description to adapt the resume to")

    current = None
    if note is not None and latest is not None:
        facts = stored_facts(latest)
        current = printed(facts, stored_content(latest), language)
    message = user_message(
        facts,
        language,
        title=posting.title,
        company=posting.company,
        description=posting.description_md,
        current=current,
        note=note,
    )
    # A call takes some 20 seconds: like a sync, which fetches before it writes,
    # it is made with no transaction open. Nothing was written yet.
    session.rollback()
    try:
        result = llm.complete_structured(
            system=SYSTEM, user=message, schema=AdaptedResume
        )
    except LLMError as error:
        add_calls(session, posting_id, error.usage, error=str(error))
        session.commit()
        raise
    add_calls(session, posting_id, result.usage)
    session.commit()

    report = validate(result.value, facts, language, default_vocabulary())
    version = ResumeVersionRow(
        job_posting_id=posting_id,
        language=language,
        content_json=result.value.model_dump(),
        facts_json=asdict(facts),
        validation_json=asdict(report),
        model=result.model,
        prompt_version=PROMPT_VERSION,
    )
    session.add(version)
    session.commit()
    return GeneratedResume(version, True, report)
