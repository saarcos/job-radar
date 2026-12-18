from dataclasses import replace
from io import BytesIO

import pytest
from pypdf import PdfReader

from jobradar.adapters.render.weasyprint_renderer import WeasyPrintRenderer
from jobradar.domain.facts import (
    Bullet,
    Certification,
    Education,
    Experience,
    FactsBundle,
    Link,
    Profile,
    Project,
    Skill,
)

PROFILE = Profile(
    full_name="Ana Pérez",
    headline="Backend Developer · Go",
    location="Lima, Peru",
    email="ana@example.com",
    phone="+51 900 000 000",
    links=(Link("GitHub", "https://github.com/example/"),),
    facts_language="es",
    summary="Construyo servicios.",
)
JOB = Experience(
    id=1,
    role="Developer",
    company="Acme",
    location="Remoto",
    start_date="2023-01",
    end_date=None,
    stack=("Go", "Redis"),
    bullets=(Bullet(1, "Diseñé la API."), Bullet(2, "Migré la base.")),
)
FACTS = FactsBundle(
    profile=PROFILE,
    experiences=(JOB,),
    projects=(
        Project(
            id=1,
            name="Tracker",
            kind="Proyecto personal",
            repo_url="https://github.com/example/tracker",
            live_url=None,
            stack=("Rust",),
            bullets=(Bullet(1, "Lo publiqué."),),
        ),
    ),
    education=(
        Education(1, "Ingeniería de Software", "Universidad Demo", "Lima", "2022-12"),
    ),
    skills=(
        Skill(1, "Backend", "Go"),
        Skill(2, "Idiomas", "Español (nativo)"),
        Skill(3, "Backend", "Redis"),
    ),
    certifications=(
        Certification(1, "Cloud Basics", "Demo Institute", "2024-03", None),
    ),
)
EMPTY = FactsBundle(
    profile=replace(PROFILE, phone=None, links=(), summary=None),
    experiences=(),
    projects=(),
    education=(),
    skills=(),
    certifications=(),
)


@pytest.fixture(scope="module")
def renderer() -> WeasyPrintRenderer:
    return WeasyPrintRenderer()


def test_the_sections_come_in_the_order_of_the_resume(renderer):
    html = renderer.to_html(FACTS, "es")

    headings = [
        "Experiencia profesional",
        "Proyectos",
        "Educación",
        "Certificaciones",
        "Habilidades",
    ]
    places = [html.index(f"<h2>{heading}</h2>") for heading in headings]
    assert places == sorted(places)


@pytest.mark.parametrize(
    ("language", "expected"),
    [
        ("es", ["Ene 2023 – Actualidad", "Dic 2022", "Tecnologías:"]),
        ("en", ["Jan 2023 – Present", "Dec 2022", "Technologies:"]),
    ],
)
def test_months_and_labels_are_in_the_language_asked(renderer, language, expected):
    html = renderer.to_html(FACTS, language)

    assert f'<html lang="{language}">' in html
    for text in expected:
        assert text in html


def test_an_unfinished_degree_says_so(renderer):
    degree = replace(FACTS.education[0], graduation_date=None)

    html = renderer.to_html(replace(FACTS, education=(degree,)), "es")

    assert "En curso" in html


def test_a_link_is_printed_as_its_address_without_the_scheme(renderer):
    html = renderer.to_html(FACTS, "es")

    assert '<a href="https://github.com/example/">github.com/example</a>' in html
    assert ">github.com/example/tracker</a>" in html


def test_skills_are_grouped_in_the_order_of_their_first_one(renderer):
    html = renderer.to_html(FACTS, "es")

    assert "Go, Redis</span>" in html
    assert html.index(">Backend</span>") < html.index(">Idiomas</span>")


def test_what_the_user_wrote_is_printed_as_text_not_as_markup(renderer):
    job = replace(JOB, bullets=(Bullet(1, "Usé <b>List<T></b> & más"),))

    html = renderer.to_html(replace(FACTS, experiences=(job,)), "es")

    assert "Usé &lt;b&gt;List&lt;T&gt;&lt;/b&gt; &amp; más" in html


def test_what_is_empty_is_left_out(renderer):
    html = renderer.to_html(EMPTY, "es")

    assert "<h2>" not in html
    assert "None" not in html
    assert "+51" not in html


def test_nothing_is_printed_without_a_profile(renderer):
    with pytest.raises(ValueError):
        renderer.to_html(replace(FACTS, profile=None), "es")


def test_the_pdf_is_one_page_with_its_text_and_the_bundled_fonts(renderer):
    reader = PdfReader(BytesIO(renderer.to_pdf(FACTS, "es")))

    assert len(reader.pages) == 1
    text = reader.pages[0].extract_text()
    for expected in ["Ana Pérez", "Diseñé la API.", "Cloud Basics", "Redis"]:
        assert expected in text
    fonts = " ".join(
        font.get_object()["/BaseFont"]
        for font in reader.pages[0]["/Resources"]["/Font"].values()
    )
    assert "IBM-Plex-Sans" in fonts
    assert "Source-Serif-4" in fonts


def test_pages_counts_the_pages_of_the_pdf(renderer):
    bullets = tuple(
        Bullet(n, "Diseñé y mantuve un servicio de pagos con colas y reintentos. " * 3)
        for n in range(1, 41)
    )
    long = replace(FACTS, experiences=(replace(JOB, bullets=bullets),))
    pdf = PdfReader(BytesIO(renderer.to_pdf(long, "es")))

    assert renderer.pages(FACTS, "es") == 1
    assert renderer.pages(long, "es") == len(pdf.pages) > 1
