"""The user's resume, as they download it."""

from dataclasses import dataclass

from pydantic import TypeAdapter
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.resume_versions import get_version
from jobradar.application.errors import ConflictError, NotFoundError
from jobradar.domain.adaptation import AdaptedResume, adapt
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.ports.renderer import ResumeRenderer


@dataclass(frozen=True)
class ResumePdf:
    """A printed resume.

    Attributes:
        language: The language it is printed in.
        content: The PDF file.
    """

    language: Language
    content: bytes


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


def version_resume(
    session: Session, renderer: ResumeRenderer, version_id: int
) -> ResumePdf:
    """A generated resume, printed from the facts it was generated with.

    Raises:
        NotFoundError: No version has this id.
    """
    version = get_version(session, version_id)
    if version is None:
        raise NotFoundError(f"resume version {version_id} not found")
    facts = TypeAdapter(FactsBundle).validate_python(version.facts_json)
    adapted = AdaptedResume.model_validate(version.content_json)
    resume = adapt(facts, adapted, version.language)
    return ResumePdf(version.language, renderer.to_pdf(resume, version.language))
