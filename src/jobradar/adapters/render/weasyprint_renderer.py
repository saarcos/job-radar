"""The resume as HTML with Jinja2, and as a PDF with WeasyPrint.

WeasyPrint needs Pango, a system library: see docs/development.md.
"""

from pathlib import Path

from jinja2 import Environment, FileSystemLoader, StrictUndefined
from weasyprint import HTML, Document

from jobradar.domain.facts import FactsBundle, Skill
from jobradar.domain.language import Language

# The stylesheet and the fonts are here too, so a PDF needs no network.
TEMPLATES = Path(__file__).parent / "templates"

_MONTHS: dict[Language, tuple[str, ...]] = {
    "es": tuple("Ene Feb Mar Abr May Jun Jul Ago Sep Oct Nov Dic".split()),
    "en": tuple("Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split()),
}

_LABELS: dict[Language, dict[str, str]] = {
    "es": {
        "experiences": "Experiencia profesional",
        "projects": "Proyectos",
        "education": "Educación",
        "certifications": "Certificaciones",
        "skills": "Habilidades",
        "stack": "Tecnologías",
        "present": "Actualidad",
        "in_progress": "En curso",
    },
    "en": {
        "experiences": "Professional experience",
        "projects": "Projects",
        "education": "Education",
        "certifications": "Certifications",
        "skills": "Skills",
        "stack": "Technologies",
        "present": "Present",
        "in_progress": "In progress",
    },
}


def _month(value: str, language: Language) -> str:
    """'2023-07' as 'Jul 2023'."""
    year, month = value.split("-")
    return f"{_MONTHS[language][int(month) - 1]} {year}"


def _address(url: str) -> str:
    """A URL as printed: without the scheme, to be read on paper."""
    return url.partition("://")[2].rstrip("/")


def _by_category(skills: tuple[Skill, ...]) -> dict[str, list[str]]:
    # Not Jinja's groupby, which sorts the groups.
    groups: dict[str, list[str]] = {}
    for skill in skills:
        groups.setdefault(skill.category, []).append(skill.name)
    return groups


# autoescape: the facts are free text. StrictUndefined: a misspelled field
# fails instead of printing nothing.
_environment = Environment(
    loader=FileSystemLoader(TEMPLATES),
    autoescape=True,
    undefined=StrictUndefined,
    trim_blocks=True,
    lstrip_blocks=True,
)
_environment.filters["month"] = _month
_environment.filters["address"] = _address


class WeasyPrintRenderer:
    """The ResumeRenderer of the app."""

    def to_html(self, facts: FactsBundle, language: Language) -> str:
        if facts.profile is None:
            raise ValueError("a resume needs a profile")
        return _environment.get_template("resume.html.j2").render(
            facts=facts,
            profile=facts.profile,
            skills=_by_category(facts.skills),
            language=language,
            labels=_LABELS[language],
        )

    def to_pdf(self, facts: FactsBundle, language: Language) -> bytes:
        return self._document(facts, language).write_pdf()

    def pages(self, facts: FactsBundle, language: Language) -> int:
        return len(self._document(facts, language).pages)

    def _document(self, facts: FactsBundle, language: Language) -> Document:
        """The resume laid out in pages, which is most of the work of a PDF."""
        html = HTML(
            string=self.to_html(facts, language),
            # What resolves resume.css and, from there, the fonts.
            base_url=f"{TEMPLATES.as_uri()}/",
        )
        return html.render()
