"""The user's resumes, as they are read and downloaded: the base one, with every
fact, and those adapted to a posting."""

from dataclasses import dataclass

from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow, ResumeVersionRow
from jobradar.adapters.persistence.repositories.applications import was_sent
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.posting_queries import get_posting
from jobradar.adapters.persistence.repositories.resume_versions import (
    get_version,
    lock_version,
    save_edit,
    versions_of,
)
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.domain.adaptation import AdaptedResume, adapt, printed
from jobradar.domain.editing import with_added_bullets
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import ValidationReport, validate
from jobradar.ports.renderer import ResumeRenderer

_FACTS = TypeAdapter(FactsBundle)
_REPORT = TypeAdapter(ValidationReport)


@dataclass(frozen=True)
class ResumePdf:
    """A printed resume.

    Attributes:
        language: The language it is printed in.
        content: The PDF file.
    """

    language: Language
    content: bytes


@dataclass(frozen=True)
class ResumeVersion:
    """A resume adapted to a posting, whole.

    Attributes:
        version: The stored version.
        facts: The facts it was generated from.
        content: What it prints: what adapt() would leave out is already out.
        validation: What the validator found; None for a version from before
            there was one.
        pages: How many pages its PDF has.
        sent: Whether the user applied with it: it can no longer be edited.
    """

    version: ResumeVersionRow
    facts: FactsBundle
    content: AdaptedResume
    validation: ValidationReport | None
    pages: int
    sent: bool


def base_resume(session: Session, renderer: ResumeRenderer) -> ResumePdf:
    """The resume with every fact, adapted to no posting.

    Printed from the facts as they are now, and not stored as a version.

    Raises:
        ConflictError: There is no profile yet, so there is no name to print.
    """
    facts = load_facts(session)
    if facts.profile is None:
        raise ConflictError("save your profile before downloading a resume")
    language = facts.profile.facts_language
    return ResumePdf(language, renderer.to_pdf(facts, language))


def list_versions(session: Session, job_posting_id: int) -> list[ResumeVersionRow]:
    """Every resume adapted to a posting, in every language, the newest first."""
    return versions_of(session, job_posting_id)


def read_version(
    session: Session, renderer: ResumeRenderer, version_id: int
) -> ResumeVersion:
    """A generated resume, with the facts it came from, as it prints.

    Its pages are counted by laying it out, which takes a fraction of a second:
    stored, the count would go stale with any change to the template.

    Raises:
        NotFoundError: No version has this id.
    """
    return whole(session, renderer, _version(session, version_id))


def edit_version(
    session: Session,
    renderer: ResumeRenderer,
    version_id: int,
    content: AdaptedResume,
    keep_interest: bool = False,
) -> ResumeVersion:
    """A generated resume, as the user edited it by hand.

    Stored in place of what there was: it is still the same version. The
    bullets the user added go into its facts. It is validated again against
    them, with the vocabulary there is now.

    Args:
        keep_interest: Leave the interest there is, and not that of the content.

    Raises:
        NotFoundError: No version has this id.
        ConflictError: It was sent with an application, which keeps what was sent.
    """
    version = version_to_change(session, version_id)
    facts = stored_facts(version)
    shown = printed(facts, stored_content(version), version.language)
    if keep_interest:
        content = content.model_copy(update={"interest": shown.interest})
    facts, content = with_added_bullets(
        facts, shown, content, _next_bullet_id(session, version)
    )
    report = checked(session, version, content, facts)
    save_edit(session, version, content, facts, report)
    session.commit()
    return whole(session, renderer, version)


def version_resume(
    session: Session, renderer: ResumeRenderer, version_id: int
) -> ResumePdf:
    """A generated resume, printed from the facts it was generated with.

    Raises:
        NotFoundError: No version has this id.
    """
    version = _version(session, version_id)
    resume = adapt(stored_facts(version), stored_content(version), version.language)
    return ResumePdf(version.language, renderer.to_pdf(resume, version.language))


def version_to_change(session: Session, version_id: int) -> ResumeVersionRow:
    """A version that no one else changes until the session commits.

    Raises:
        NotFoundError: No version has this id.
        ConflictError: It was sent with an application, which keeps what was sent.
    """
    version = _found(lock_version(session, version_id), version_id)
    if was_sent(session, version_id):
        raise ConflictError(
            "this resume was sent with your application: regenerate it to change it"
        )
    return version


def checked(
    session: Session,
    version: ResumeVersionRow,
    content: AdaptedResume,
    facts: FactsBundle,
) -> ValidationReport:
    """What the validator finds in a version that now says this, from these facts."""
    posting_id = version.job_posting_id
    posting = None if posting_id is None else get_posting(session, posting_id)
    return validate(
        content,
        facts,
        version.language,
        default_vocabulary(),
        posting="" if posting is None else posting_text(posting),
    )


def posting_text(posting: JobPostingRow) -> str:
    """What a posting says, to check a resume against it."""
    return f"{posting.title}\n{posting.company}\n{posting.description_md or ''}"


def stored_facts(version: ResumeVersionRow) -> FactsBundle:
    """The facts a version was generated from."""
    return _FACTS.validate_python(version.facts_json)


def stored_content(version: ResumeVersionRow) -> AdaptedResume:
    """A version as the model answered it, or as the user left it."""
    return AdaptedResume.model_validate(version.content_json)


def stored_report(version: ResumeVersionRow) -> ValidationReport | None:
    """What the validator found in a version; None if it never ran on it."""
    if version.validation_json is None:
        return None
    return _REPORT.validate_python(version.validation_json)


def whole(
    session: Session, renderer: ResumeRenderer, version: ResumeVersionRow
) -> ResumeVersion:
    """A stored version, as it prints."""
    facts = stored_facts(version)
    content = printed(facts, stored_content(version), version.language)
    pages = renderer.pages(adapt(facts, content, version.language), version.language)
    return ResumeVersion(
        version,
        facts,
        content,
        stored_report(version),
        pages,
        was_sent(session, version.id),
    )


def _next_bullet_id(session: Session, version: ResumeVersionRow) -> int:
    """An id that no bullet has in any resume for the same posting.

    A version made from another keeps its bullets, and both can be edited since:
    the same id has to be the same bullet to compare them.
    """
    posting = version.job_posting_id
    versions = [version] if posting is None else versions_of(session, posting)
    ids = [0]
    for facts in map(stored_facts, versions):
        ids += [bullet.id for job in facts.experiences for bullet in job.bullets]
        ids += [bullet.id for project in facts.projects for bullet in project.bullets]
    return max(ids) + 1


def _version(session: Session, version_id: int) -> ResumeVersionRow:
    return _found(get_version(session, version_id), version_id)


def _found(version: ResumeVersionRow | None, version_id: int) -> ResumeVersionRow:
    if version is None:
        raise NotFoundError(f"resume version {version_id} not found")
    return version
