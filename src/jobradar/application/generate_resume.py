"""Adapting the resume to a posting."""

from dataclasses import asdict, dataclass

from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.adapters.persistence.repositories.posting_queries import get_posting
from jobradar.adapters.persistence.repositories.resume_versions import latest_version
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.application.resume_prompt import PROMPT_VERSION, SYSTEM, user_message
from jobradar.domain.adaptation import AdaptedResume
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
) -> GeneratedResume:
    """The resume adapted to a posting, asking a model only if there is none.

    What the call cost is committed first, also when it fails.

    Args:
        language: None for the posting's, or else the language of the facts.
        regenerate: Ask again although there is a version in this language.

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
    if not regenerate:
        version = latest_version(session, posting_id, language)
        if version is not None:
            return GeneratedResume(version, False, _stored_report(version))
    if not posting.description_md:
        raise ConflictError("the posting has no description to adapt the resume to")

    message = user_message(
        facts,
        language,
        title=posting.title,
        company=posting.company,
        description=posting.description_md,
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


def _stored_report(version: ResumeVersionRow) -> ValidationReport | None:
    if version.validation_json is None:
        return None
    return TypeAdapter(ValidationReport).validate_python(version.validation_json)
