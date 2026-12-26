"""Adapting the resume to a posting."""

from dataclasses import asdict, dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow, ResumeVersionRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.posting_queries import get_posting
from jobradar.adapters.persistence.repositories.resume_versions import (
    latest_version,
    resume_lock,
)
from jobradar.application.ask_model import ask_model
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.application.resume_prompt import PROMPT_VERSION, SYSTEM, user_message
from jobradar.application.resumes import (
    posting_text,
    stored_content,
    stored_facts,
    stored_report,
)
from jobradar.domain.adaptation import AdaptedResume, printed, with_jobs
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import ValidationReport, validate
from jobradar.ports.llm import LLMClient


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
            now. The new version keeps those same facts, and the same jobs in
            the same order: the user may have changed them.

    Raises:
        NotFoundError: No posting has this id.
        ConflictError: There is no profile, neither a job nor a project, or the
            posting has no description. Or another request is having a resume
            written for this posting, in any language: a model would be paid
            twice, and reloading the page while one is written is enough for it.
        LLMError: The model gave no usable answer.
    """
    posting = get_posting(session, posting_id)
    if posting is None:
        raise NotFoundError(f"posting {posting_id} not found")
    facts = load_facts(session)
    if facts.profile is None:
        raise ConflictError("save your profile before generating a resume")
    if not facts.experiences and not facts.projects:
        raise ConflictError(
            "add a job or a project to your resume before generating one"
        )
    language = language or posting.language or facts.profile.facts_language
    with resume_lock(session, posting_id) as acquired:
        # Read with the lock on: the version that another request has just
        # finished is already there.
        latest = latest_version(session, posting_id, language)
        if not regenerate and latest is not None:
            return GeneratedResume(latest, False, stored_report(latest))
        if not acquired:
            raise ConflictError("a resume for this posting is already being written")
        return _write(session, llm, posting, facts, language, latest, note)


def _write(
    session: Session,
    llm: LLMClient,
    posting: JobPostingRow,
    facts: FactsBundle,
    language: Language,
    latest: ResumeVersionRow | None,
    note: str | None,
) -> GeneratedResume:
    if not posting.description_md:
        raise ConflictError("the posting has no description to adapt the resume to")

    # Before the model is asked, which expires the row.
    posting_id = posting.id
    wanted = posting_text(posting)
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
    # Nothing was written yet, so there is nothing for it to lose.
    result = ask_model(
        session,
        llm,
        task="resume",
        system=SYSTEM,
        user=message,
        schema=AdaptedResume,
        job_posting_id=posting_id,
    )

    jobs = facts.experiences if current is None else current.experiences
    content = with_jobs(facts, result.value, [job.id for job in jobs])
    report = validate(content, facts, language, default_vocabulary(), posting=wanted)
    version = ResumeVersionRow(
        job_posting_id=posting_id,
        language=language,
        content_json=content.model_dump(),
        facts_json=asdict(facts),
        validation_json=asdict(report),
        model=result.model,
        prompt_version=PROMPT_VERSION,
    )
    session.add(version)
    session.commit()
    return GeneratedResume(version, True, report)
