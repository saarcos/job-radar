from dataclasses import astuple

import pytest

from jobradar.domain.imported_facts import (
    ImportedCertification,
    ImportedEducation,
    ImportedExperience,
    ImportedFacts,
    ImportedProfile,
    ImportedProject,
    ImportedSkill,
    not_as_in_the_pdf,
    not_in_what_was_typed,
)
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import Technology, TechVocabulary

VOCABULARY = TechVocabulary(
    [
        Technology("python", ("Python",)),
        Technology("fastapi", ("FastAPI",), implies=("python",)),
        Technology("postgresql", ("PostgreSQL", "Postgres")),
        Technology("kubernetes", ("Kubernetes", "K8s")),
        Technology("go", ("Go", "Golang"), case_sensitive=True),
        Technology("nodejs", ("Node.js", "Node"), case_sensitive=True),
    ]
)


def draft(
    *bullets: str,
    summary: str = "",
    stack: tuple[str, ...] = (),
    skills: tuple[str, ...] = (),
    project: tuple[str, ...] = (),
    name: str = "",
    role: str = "",
    language: Language = "en",
) -> ImportedFacts:
    """A draft that says only this: what is left out is not stated."""
    return ImportedFacts(
        profile=ImportedProfile(
            full_name="Ada Example",
            headline="",
            location="",
            email="",
            phone="",
            links=[],
            facts_language=language,
            summary=summary,
        ),
        experiences=[
            ImportedExperience(
                role=role,
                company=name,
                location="",
                dates="",
                start_date="",
                end_date="",
                current=False,
                stack=list(stack),
                bullets=list(bullets),
                questions=[],
            )
        ],
        projects=[
            ImportedProject(
                name=name,
                kind="",
                repo_url="",
                live_url="",
                stack=[],
                bullets=list(project),
                questions=[],
            )
        ],
        education=[
            ImportedEducation(
                degree=role,
                institution=name,
                location="",
                dates="",
                graduation_date="",
            )
        ],
        skills=[ImportedSkill(category="Skills", name=name) for name in skills],
        certifications=[
            ImportedCertification(
                name=name, issuer=name, dates="", issued_date="", url=""
            )
        ],
    )


def in_pdf(facts: ImportedFacts, text: str) -> list[str]:
    return [doubt.text for doubt in not_as_in_the_pdf(facts, text)]


def typed(facts: ImportedFacts, text: str) -> list[tuple[str, ...]]:
    return [astuple(doubt) for doubt in not_in_what_was_typed(facts, text, VOCABULARY)]


# What the model answers


@pytest.mark.parametrize("month", ["2021", "March 2021", "2021-13", "0203-01", "?"])
def test_a_date_with_no_month_is_left_empty(month):
    # An invented month would be printed in every resume.
    job = draft().experiences[0].model_dump() | {"start_date": month, "end_date": month}

    read = ImportedExperience.model_validate(job)

    assert (read.start_date, read.end_date) == ("", "")


def test_a_month_is_kept_wherever_there_is_one():
    job = draft().experiences[0].model_dump() | {"start_date": "2021-03"}
    degree = {"degree": "B.Sc.", "institution": "MIT", "location": "", "dates": ""}
    course = {"name": "CKA", "issuer": "CNCF", "dates": "", "url": ""}

    assert ImportedExperience.model_validate(job).start_date == "2021-03"
    assert (
        ImportedEducation.model_validate(
            degree | {"graduation_date": "2018-12"}
        ).graduation_date
        == "2018-12"
    )
    assert (
        ImportedCertification.model_validate(
            course | {"issued_date": "2024-01"}
        ).issued_date
        == "2024-01"
    )


# Against a PDF


def test_what_was_copied_leaves_no_doubt():
    facts = draft(
        "Built a billing service.",
        summary="Backend developer.",
        stack=("Python",),
        skills=("C++", "English (C1)"),
        project=("Reads two sources.",),
    )
    text = """Backend developer.
        Built a billing service. Python
        Radar: Reads two sources.
        Skills: C++, English (C1)"""

    assert in_pdf(facts, text) == []


@pytest.mark.parametrize(
    "text",
    [
        "handles 40,000 invoices\na month for twelve coun-\ntries",  # cut in lines
        "Handles 40,000 invoices a month for twelve countries",  # another case
        "handles  40,000 invoices a month\u00a0for twelve countries",  # other spaces
    ],
)
def test_how_the_pdf_cuts_a_text_is_no_difference(text):
    facts = draft("handles 40,000 invoices a month for twelve countries")

    assert in_pdf(facts, text) == []


def test_letters_and_quotes_drawn_as_others_are_no_difference():
    facts = draft('Defined the team\'s "golden path" - and its office hours')

    assert (
        in_pdf(facts, "De\ufb01ned the team’s “golden path” – and its o\ufb03ce hours")
        == []
    )


def test_an_accent_kept_apart_from_its_letter_is_no_difference():
    facts = draft("Diseñé la facturación.", skills=("Gestión",))

    assert in_pdf(facts, "Disen\u0303e\u0301 la facturacio\u0301n. Gestio\u0301n") == []


def test_an_accent_the_pdf_draws_before_its_letter_is_no_difference():
    facts = draft("Diseñé la facturación.")

    assert in_pdf(facts, "Dise\u02dcn\u00b4e la facturaci\u00b4on.") == []


def test_a_bullet_that_was_rewritten_is_in_doubt():
    facts = draft(
        "Led the billing team.", "Wrote tests.", project=("Used by 500 people.",)
    )

    assert in_pdf(
        facts, "Helped the billing team. Wrote tests. Used by 50 people."
    ) == [
        "Led the billing team.",
        "Used by 500 people.",
    ]


def test_a_summary_a_technology_or_a_skill_that_was_added_is_in_doubt():
    facts = draft(summary="Senior developer.", stack=("Docker",), skills=("AWS",))

    assert in_pdf(facts, "Developer.") == ["Senior developer.", "Docker", "AWS"]


def test_a_company_or_a_role_that_is_not_in_the_pdf_is_in_doubt():
    facts = draft(name="Globex", role="Tech Lead")

    assert in_pdf(facts, "Acme, Developer") == ["Tech Lead", "Globex"]
    assert in_pdf(facts, "Globex, Tech\nLead") == []


@pytest.mark.parametrize(
    ("name", "text"),
    [
        ("Go", "Google, Django"),
        ("SQL", "PostgreSQL"),
        ("C", "C++ and C#"),
        ("R", "React"),
    ],
)
def test_a_name_inside_another_is_not_that_name(name, text):
    assert in_pdf(draft(skills=(name,)), text) == [name]


def test_a_text_is_in_doubt_once():
    assert in_pdf(draft(stack=("Docker",), skills=("Docker",)), "") == ["Docker"]


def test_a_doubt_about_a_name_says_which():
    # The screen shows the skills of a group in one field.
    doubts = not_as_in_the_pdf(draft("Led it.", skills=("Docker",)), "")

    assert [astuple(doubt) for doubt in doubts] == [
        ("Led it.", "The PDF does not say it like this."),
        ("Docker", "Docker: not in the PDF."),
    ]


# Against what the user typed


def test_a_text_can_be_written_better_than_it_was_typed():
    facts = draft(
        "Built APIs for 3 clients in FastAPI and PostgreSQL.",
        summary="Backend developer with 2 years of experience.",
        stack=("FastAPI", "PostgreSQL"),
        skills=("Python",),
    )

    text = "im a backend dev, two years. did apis w fastapi + postgres for 3 clients"
    assert typed(facts, text) == []


def test_a_number_or_a_technology_that_was_not_typed_is_in_doubt():
    facts = draft("Cut costs by 40% moving 12 services to Kubernetes.", "Wrote tests.")

    assert typed(facts, "moved some services, cut costs. wrote tests") == [
        (
            "Cut costs by 40% moving 12 services to Kubernetes.",
            "12, 40, Kubernetes: not in what you wrote.",
        )
    ]


def test_a_stack_or_a_skill_that_was_not_typed_is_in_doubt():
    facts = draft(stack=("Kubernetes",), skills=("Teamwork", "python"))

    assert typed(facts, "python dev") == [
        ("Kubernetes", "Kubernetes: not in what you wrote."),
        ("Teamwork", "Teamwork: not in what you wrote."),
    ]


def test_a_name_that_is_also_a_word_can_be_typed_in_lowercase():
    # find() only sees 'Go' in its case; the stack says which word it was.
    facts = draft("Wrote a service in Go.", stack=("Go",))

    assert typed(facts, "wrote a service in go") == []


def test_a_technology_can_be_typed_by_any_of_its_names():
    facts = draft("Wrote APIs in Go and Node.js.", stack=("Go", "Node.js"))

    assert typed(facts, "wrote apis in golang and node") == []


def test_what_was_typed_without_accents_is_not_in_doubt():
    facts = draft(name="Telefónica", skills=("Inglés",), language="es")

    assert typed(facts, "trabaje en telefonica, hablo ingles") == []


def test_a_number_can_be_typed_in_words():
    facts = draft("Mantuve un sistema de 20.000 pagos al día.", language="es")

    assert typed(facts, "un sistema que hace veinte mil pagos al dia") == []


def test_a_company_that_was_not_typed_is_in_doubt_but_a_role_is_worded():
    facts = draft(name="Globex", role="Backend Developer")

    assert typed(facts, "backend dev at acme") == [
        ("Globex", "Globex: not in what you wrote.")
    ]
