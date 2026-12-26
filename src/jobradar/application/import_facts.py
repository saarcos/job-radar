"""Turning a resume, or what the user types, into a draft of their facts.

Nothing is stored here but the cost of the call: the user reviews the draft, and
save_first_facts() stores what they confirm.
"""

from dataclasses import dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.pdf_text import NoTextError, UnreadablePdfError, read_pdf
from jobradar.application.ask_model import ask_model
from jobradar.application.errors import UnusableInputError
from jobradar.application.facts import refuse_if_there_are_facts
from jobradar.application.import_prompt import PDF_SYSTEM, TYPED_SYSTEM
from jobradar.domain.imported_facts import (
    Doubt,
    ImportedFacts,
    not_as_in_the_pdf,
    not_in_what_was_typed,
)
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.ports.llm import LLMClient

MAX_PDF_MEGABYTES = 5
# So that no call is paid for what cannot give a resume, or is none: 30,000
# characters are some ten pages.
MIN_WORDS = 30
MAX_CHARACTERS = 30_000


@dataclass(frozen=True)
class FactsDraft:
    """Facts for the user to review.

    Attributes:
        facts: What the model read.
        doubts: What in it may not come from the user.
    """

    facts: ImportedFacts
    doubts: list[Doubt]


def draft_from_pdf(session: Session, llm: LLMClient, data: bytes) -> FactsDraft:
    """The facts a resume in PDF states.

    Raises:
        ConflictError: There are facts already.
        UnusableInputError: The file has nothing to read, or too much. Its
            code is 'no_text' for a PDF with no text, as a scan.
        LLMError: The model gave no usable answer.
    """
    refuse_if_there_are_facts(session)
    if len(data) > MAX_PDF_MEGABYTES * 1_000_000:
        raise UnusableInputError(f"the PDF is larger than {MAX_PDF_MEGABYTES} MB")
    try:
        text = read_pdf(data)
    except UnreadablePdfError as error:
        code = "no_text" if isinstance(error, NoTextError) else None
        raise UnusableInputError(
            f"the PDF cannot be read: {error}", code=code
        ) from error
    facts = _read(session, llm, PDF_SYSTEM, text)
    return FactsDraft(facts, not_as_in_the_pdf(facts, text))


def draft_from_text(session: Session, llm: LLMClient, text: str) -> FactsDraft:
    """The facts in what the user typed about themselves, worded as a resume.

    Raises:
        ConflictError: There are facts already.
        UnusableInputError: The text is too short or too long.
        LLMError: The model gave no usable answer.
    """
    refuse_if_there_are_facts(session)
    facts = _read(session, llm, TYPED_SYSTEM, text)
    return FactsDraft(facts, not_in_what_was_typed(facts, text, default_vocabulary()))


def _read(session: Session, llm: LLMClient, system: str, text: str) -> ImportedFacts:
    if len(text.split()) < MIN_WORDS:
        raise UnusableInputError(
            f"that is too little to write a resume from: {MIN_WORDS} words or more"
        )
    if len(text) > MAX_CHARACTERS:
        raise UnusableInputError(
            f"that is too long for a resume: {MAX_CHARACTERS:,} characters at most"
        )
    return ask_model(
        session, llm, task="import", system=system, user=text, schema=ImportedFacts
    ).value
