"""The years a posting asks for, on sentences of real postings."""

import pytest

from jobradar.domain.years import YearsAsked, years_asked


@pytest.mark.parametrize(
    ("text", "years"),
    [
        ("5+ years of experience in software", 5),
        ("Five (5) years of experience as a software engineer", 5),
        ("10 or more years of relevant professional experience", 10),
        ("At least two years building LLM-based systems", 2),
        ("Minimum of 7 years as a technical leader", 7),
        ("1+ years building LLM-powered features", 1),
        ("React.js: 3+ yrs", 3),
        ("Over 10 years of experience in value consulting", 10),
        ("6 years of relevant experience", 6),
        ("20+ years in software development", 20),
        ("You have been a software developer for 5+ years", 5),
        ("5+ years in business development or partner management", 5),
        ("Al menos dos años de experiencia", 2),
        ("Experiencia laboral: 2 años, deseable", 2),
        ("Mínimo 3 años desarrollando aplicaciones React", 3),
        ("Experiencia mínima de 4 años en funciones similares", 4),
        ("Experiencia: más de 5 años trabajando con AWS", 5),
        ("3 o más años en ingeniería de software", 3),
        ("+7 años en ingeniería de software", 7),
        ("2 años o más como arquitecto", 2),
        ("Automatización de pruebas, 4 años mínimo", 4),
        ("4 años de trayectoria reciente con estas tecnologías", 4),
    ],
)
def test_a_figure_asked_for_is_read(text, years):
    assert years_asked(text) == YearsAsked(years, (text,))


@pytest.mark.parametrize(
    ("text", "years"),
    [
        ("3-5 years of experience", 3),
        ("3 – 5+ years in security", 3),
        ("5 to 8 years in a similar role", 5),
        ("5 a 8 años en empresas de tecnología", 5),
        ("Entre 2 y 4 años de experiencia", 2),
    ],
)
def test_a_range_asks_for_its_lowest(text, years):
    found = years_asked(text)

    assert found is not None
    assert found.most == years


@pytest.mark.parametrize(
    "text",
    [
        # The company's own.
        "Con más de 25 años de trayectoria, hemos creado una plataforma",
        "Somos una empresa chilena con 10 años de trayectoria",
        "Building on more than 25 years of experience, we help customers",
        "Empresa líder con más de 19 años de experiencia en streaming",
        "Desde hace 6 años diseñamos soluciones",
        "Por más de 6 años creamos y ejecutamos proyectos",
        "Many employees have been with us 10, 15, and 20+ years!",
        "We have been working with them for 20+ years",
        "In business for almost 30 years",
        # Time that is not experience.
        "60 million users in 3 years",
        "Over the next 3-5 years we will grow",
        "Trained on 17 years of hospitality data",
        "Proyecto de 1 año, con opción de extensión",
        # Studies, age and benefits.
        "Carrera de 4 a 5 años",
        "Carrera universitaria de 4 a 5 años",
        "Formación universitaria (carreras de 4 a 5 años de estudio)",
        "You must be at least 18 years old",
        "Debes tener al menos 18 años de edad",
        "15 días al año",
        "1 month paid sabbatical every 5 years",
        "Increased PTO at 3 year and 10 year anniversary",
        "Licencia clase B (mínimo 1 año de antigüedad)",
        # No floor to ask for.
        "0 a 2 años de experiencia",
        "0-2 years of experience",
        "Experiencia desde menos de 1 año",
        # Not a figure.
        "Several years of experience",
        "Founded in 2015, years ahead of its time",
    ],
)
def test_other_years_do_not_count(text):
    assert years_asked(text) is None


def test_the_largest_counts_and_every_sentence_is_quoted():
    text = (
        "About us. We grew in 3 years.\n\n"
        "- **7+ years** as an engineer, including 2+ years leading\n"
        "- Python. 5+ years of React is a plus.\n"
    )

    assert years_asked(text) == YearsAsked(
        7,
        (
            "7+ years as an engineer, including 2+ years leading",
            "5+ years of React is a plus.",
        ),
    )


def test_a_very_long_sentence_is_quoted_around_its_largest_figure():
    # Some postings are one paragraph with no full stop.
    text = f"{'We build tools, ' * 40}5+ years of Python, {'and we ship them, ' * 40}"

    found = years_asked(text)

    assert found is not None
    [quote] = found.quotes
    assert "5+ years of Python" in quote
    assert len(quote) <= 300
    assert quote.startswith("… ") and quote.endswith(" …")
    # Whole words, as the posting has them.
    assert quote.strip("… ") in text


def test_a_sentence_said_twice_is_quoted_once():
    text = "5+ years of experience\n\n5+ years of experience"

    assert years_asked(text) == YearsAsked(5, ("5+ years of experience",))


@pytest.mark.parametrize("text", [None, "", "We build our API with Python."])
def test_a_posting_without_years_asks_for_none(text):
    assert years_asked(text) is None
