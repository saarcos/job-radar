from typing import Protocol

from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language


class ResumeRenderer(Protocol):
    """Turns facts into the printed resume.

    It prints what it is given, whole and in order. A resume adapted to a
    posting is another FactsBundle, with what was chosen and reworded.

    Both methods raise ValueError if the bundle has no profile: a resume needs
    a name.
    """

    def to_html(self, facts: FactsBundle, language: Language) -> str:
        """The resume as HTML.

        Args:
            language: The language of the headings and the months. The facts
                are printed as they are.
        """
        ...

    def to_pdf(self, facts: FactsBundle, language: Language) -> bytes:
        """The same resume as to_html, as a PDF."""
        ...
