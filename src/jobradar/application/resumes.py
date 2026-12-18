"""The user's resumes, as they are read and downloaded: the base one, with every
fact, and those adapted to a posting."""

from dataclasses import dataclass

from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ResumeVersionRow
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.resume_versions import (
    get_version,
    versions_of,
)
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.domain.adaptation import AdaptedResume, adapt, printed
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.domain.validation import ValidationReport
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
    """

    version: ResumeVersionRow
    facts: FactsBundle
    content: AdaptedResume
    validation: ValidationReport | None
    pages: int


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
    version = _version(session, version_id)
    facts = stored_facts(version)
    content = printed(facts, stored_content(version), version.language)
    pages = renderer.pages(adapt(facts, content, version.language), version.language)
    return ResumeVersion(version, facts, content, stored_report(version), pages)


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


def _version(session: Session, version_id: int) -> ResumeVersionRow:
    version = get_version(session, version_id)
    if version is None:
        raise NotFoundError(f"resume version {version_id} not found")
    return version
