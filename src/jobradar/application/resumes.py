"""The user's resume, as they download it."""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.application.errors import ConflictError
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
