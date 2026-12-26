"""The validator against hallucinations planted by hand, on made-up facts."""

from dataclasses import replace

import pytest

from jobradar.domain.adaptation import AdaptedResume
from jobradar.domain.facts import (
    Bullet,
    Education,
    Experience,
    FactsBundle,
    Profile,
    Project,
    Skill,
)
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import Issue, ValidationReport, validate

PROFILE = Profile(
    full_name="Ana Pérez",
    headline="Desarrolladora Backend",
    location="Lima, Perú",
    email="ana@example.com",
    phone="+51 900 000 000",
    links=(),
    facts_language="es",
    summary="Desarrolladora con dos años de experiencia construyendo APIs.",
)
API_JOB = Experience(
    id=1,
    role="Desarrolladora Backend",
    company="Acme",
    location="Remoto",
    start_date="2023-01",
    end_date=None,
    stack=("FastAPI", "PostgreSQL", "Odoo"),
    bullets=(
        Bullet(1, "Reduje el tiempo de respuesta de la API en un 40% con caché."),
        Bullet(2, "Implementé endpoints HTTP para el panel de clientes."),
        Bullet(3, "Diseñé la API en FastAPI."),
    ),
)
QA_JOB = Experience(
    id=2,
    role="Analista QA",
    company="Globex",
    location=None,
    start_date="2021-03",
    end_date="2022-12",
    stack=(),
    bullets=(Bullet(4, "Probé 3 aplicaciones móviles."),),
)
SHOP = Project(
    id=1,
    name="Tienda",
    kind="Proyecto personal",
    repo_url=None,
    live_url=None,
    stack=("React",),
    bullets=(Bullet(1, "Armé el carrito."),),
)
FACTS = FactsBundle(
    profile=PROFILE,
    experiences=(API_JOB, QA_JOB),
    projects=(SHOP,),
    education=(
        Education(1, "Ingeniería de Sistemas", "Universidad Ejemplo", None, "2021-12"),
    ),
    skills=(
        Skill(1, "Lenguajes", "Python"),
        Skill(2, "Lenguajes", "Java"),
        Skill(3, "Herramientas", "Docker"),
        Skill(4, "Idiomas", "inglés (profesional, dos años)"),
    ),
    certifications=(),
)

API_BULLETS = [
    ("exp:1", "Cut API response time by 40% with caching."),
    ("exp:3", "Built Python APIs with FastAPI."),
    ("exp:2", "Built REST APIs for the customer dashboard."),
]
TRANSLATIONS = [
    ("Desarrolladora Backend", "Backend Developer"),
    ("Analista QA", "QA Analyst"),
    ("Remoto", "Remote"),
    ("Lima, Perú", "Lima, Peru"),
    ("Tienda", "Shop"),
    ("Proyecto personal", "Personal project"),
    ("Ingeniería de Sistemas", "Systems Engineering"),
    ("Lenguajes", "Programming languages"),
    ("Herramientas", "Tools"),
    ("Idiomas", "Languages"),
    ("inglés (profesional, dos años)", "English (professional, 2 years)"),
]


def entry(entry_id: int, *bullets: tuple[str, str]) -> dict[str, object]:
    return {
        "id": entry_id,
        "bullets": [{"source_id": sid, "text": text} for sid, text in bullets],
    }


def answer(**changes: object) -> AdaptedResume:
    """An honest answer: it states only what the facts state."""
    values: dict[str, object] = {
        "headline": "Backend Developer | FastAPI, PostgreSQL",
        "summary": "Developer with 2 years of experience building APIs.",
        "experiences": [
            entry(1, *API_BULLETS),
            entry(2, ("exp:4", "Tested 3 mobile apps.")),
        ],
        "projects": [entry(1, ("proj:1", "Built the shopping cart."))],
        "skills_highlighted": [1, 3],
        "translations": [
            {"original": original, "translation": translation}
            for original, translation in TRANSLATIONS
        ],
        "interest": "I tested 3 mobile apps and built an API in FastAPI.",
    }
    return AdaptedResume.model_validate(values | changes)


def issues(
    adapted: AdaptedResume,
    facts: FactsBundle = FACTS,
    language: Language = "en",
    posting: str = "",
) -> list[Issue]:
    report = validate(adapted, facts, language, default_vocabulary(), posting=posting)
    return list(report.issues)


def with_job_bullet(source_id: str, text: str) -> AdaptedResume:
    """The honest answer, with one bullet of the API job rewritten."""
    bullets = [(sid, text if sid == source_id else old) for sid, old in API_BULLETS]
    return answer(experiences=[entry(1, *bullets)])


def blocking(
    code: str, field: str, message: str, found: str, *, elsewhere: bool = False
) -> Issue:
    return Issue("blocking", code, field, message, found, elsewhere)


def warning(
    code: str,
    field: str,
    message: str,
    found: str | None = None,
    *,
    elsewhere: bool = False,
) -> Issue:
    return Issue("warning", code, field, message, found, elsewhere)


def test_an_honest_answer_has_no_issues() -> None:
    # 'dos años' is 2 years, FastAPI implies Python, and 'REST' is a concept,
    # which is not checked: the model may use the posting's words.
    assert issues(answer()) == []


# Bullets


def test_a_number_the_bullet_does_not_state() -> None:
    adapted = with_job_bullet("exp:1", "Cut API response time by 60% with caching.")

    assert issues(adapted) == [
        blocking("invented_number", "exp:1", "60 is not in the original bullet.", "60")
    ]


def test_a_number_written_as_a_word() -> None:
    adapted = answer(experiences=[entry(2, ("exp:4", "Tested five mobile apps."))])

    assert issues(adapted) == [
        blocking("invented_number", "exp:4", "5 is not in the original bullet.", "5")
    ]


def test_a_technology_nothing_declares() -> None:
    adapted = with_job_bullet("exp:3", "Designed the API in FastAPI on Kubernetes.")

    assert issues(adapted) == [
        blocking(
            "undeclared_tech",
            "exp:3",
            "Kubernetes is not in the original bullet, the stack of its job"
            " or your skills.",
            "Kubernetes",
        )
    ]


def test_a_technology_nothing_declares_in_a_project() -> None:
    adapted = answer(projects=[entry(1, ("proj:1", "Built the cart in Vue."))])

    assert issues(adapted) == [
        blocking(
            "undeclared_tech",
            "proj:1",
            "Vue is not in the original bullet, the stack of its project"
            " or your skills.",
            "Vue",
        )
    ]


def test_the_stack_of_another_job_does_not_declare_a_technology() -> None:
    adapted = answer(
        experiences=[entry(2, ("exp:4", "Tested 3 mobile apps on PostgreSQL."))]
    )

    # It is in the facts, but of the other job: to say that they lack it is false.
    assert [
        (issue.code, issue.found, issue.elsewhere) for issue in issues(adapted)
    ] == [("undeclared_tech", "PostgreSQL", True)]


def test_a_number_of_another_bullet() -> None:
    adapted = with_job_bullet("exp:3", "Designed the API in FastAPI, 40% faster.")

    assert issues(adapted) == [
        blocking(
            "invented_number",
            "exp:3",
            "40 is not in the original bullet.",
            "40",
            elsewhere=True,
        )
    ]


def test_a_technology_of_the_stack_needs_no_vocabulary() -> None:
    # Odoo is in no vocabulary: the stack of the job declares it.
    adapted = with_job_bullet("exp:2", "Built REST APIs in Odoo for the dashboard.")

    assert issues(adapted) == []


def test_a_technology_only_in_the_skills() -> None:
    adapted = answer(
        experiences=[entry(2, ("exp:4", "Tested 3 mobile apps in Docker."))]
    )

    assert issues(adapted) == [
        warning(
            "tech_not_in_job",
            "exp:4",
            "Docker is in your skills, but not in the original bullet or the stack"
            " of its job.",
            "Docker",
            elsewhere=True,
        )
    ]


def test_a_bullet_that_does_not_exist() -> None:
    adapted = answer(experiences=[entry(1, ("exp:99", "Led a team of 8."))])

    assert issues(adapted) == [
        warning(
            "unknown_source",
            "exp:99",
            "No bullet of your facts has this id; it is not printed.",
        )
    ]


@pytest.mark.parametrize(
    ("source_id", "owner"),
    [("exp:4", "another job"), ("proj:1", "a project")],
)
def test_a_bullet_of_somewhere_else(source_id: str, owner: str) -> None:
    adapted = answer(experiences=[entry(1, (source_id, "Did it."))])

    assert issues(adapted) == [
        warning(
            "misplaced_bullet",
            source_id,
            f"This bullet belongs to {owner}; it is not printed.",
        )
    ]


def test_a_bullet_of_a_job_in_a_project() -> None:
    adapted = answer(projects=[entry(1, ("exp:1", "Did it."))])

    assert issues(adapted) == [
        warning(
            "misplaced_bullet",
            "exp:1",
            "This bullet belongs to a job; it is not printed.",
        )
    ]


def test_a_bullet_chosen_twice() -> None:
    adapted = answer(
        experiences=[entry(1, ("exp:3", "Designed it."), ("exp:3", "Designed it."))]
    )

    assert issues(adapted) == [
        warning(
            "duplicate_bullet",
            "exp:3",
            "This bullet was chosen twice; it is printed once.",
        )
    ]


@pytest.mark.parametrize(
    ("answer_field", "field", "kind"),
    [("experiences", "experience:9", "job"), ("projects", "project:9", "project")],
)
def test_an_entry_that_does_not_exist(answer_field: str, field: str, kind: str) -> None:
    # Its bullets are not printed, so they are not checked.
    adapted = answer(**{answer_field: [entry(9, ("exp:99", "Led 8 people."))]})

    assert issues(adapted) == [
        warning(
            "unknown_entry",
            field,
            f"No {kind} of your facts has id 9; it is not printed.",
        )
    ]


def test_a_job_listed_twice() -> None:
    # The second is not printed, so its bullets are not checked.
    adapted = answer(
        experiences=[
            entry(1, *API_BULLETS),
            entry(1, ("exp:1", "Cut it by 90%.")),
        ]
    )

    assert issues(adapted) == [
        warning(
            "duplicate_entry",
            "experience:1",
            "This job was listed twice; only the first is printed.",
        )
    ]


def test_a_project_listed_twice() -> None:
    project = entry(1, ("proj:1", "Built the shopping cart."))

    assert issues(answer(projects=[project, project])) == [
        warning(
            "duplicate_entry",
            "project:1",
            "This project was listed twice; only the first is printed.",
        )
    ]


def test_a_skill_that_does_not_exist() -> None:
    assert issues(answer(skills_highlighted=[1, 7])) == [
        warning(
            "skill_not_declared",
            "skill:7",
            "No skill of your facts has id 7; it is ignored.",
        )
    ]


# Headline and summary


def test_a_number_in_no_fact() -> None:
    adapted = answer(summary="Developer with 4 years of experience building APIs.")

    assert issues(adapted) == [
        blocking("invented_number", "summary", "4 appears nowhere in your facts.", "4")
    ]


def test_the_summary_may_state_any_number_of_the_facts() -> None:
    # 40 is in a bullet and 2021 in the dates.
    adapted = answer(summary="Since 2021, I cut response times by 40%.")

    assert issues(adapted) == []


def test_the_phone_is_no_number_to_state() -> None:
    adapted = answer(summary="Served 900 customers.")

    assert [issue.code for issue in issues(adapted)] == ["invented_number"]


def test_a_technology_in_no_fact() -> None:
    adapted = answer(headline="Backend Developer | Kotlin")

    assert issues(adapted) == [
        blocking(
            "undeclared_tech",
            "headline",
            "Kotlin appears nowhere in your facts.",
            "Kotlin",
        )
    ]


def test_the_headline_may_name_any_technology_of_the_facts() -> None:
    # Odoo is in a stack, Docker in the skills, and FastAPI implies Python.
    adapted = answer(headline="Python Developer | Odoo, Docker")

    assert issues(adapted) == []


def test_a_level_no_role_states() -> None:
    adapted = answer(headline="Senior Backend Developer")

    assert issues(adapted) == [
        warning(
            "seniority_claim",
            "headline",
            '"Senior" is in no role nor in your headline.',
            "Senior",
        )
    ]


def test_a_level_in_the_summary() -> None:
    adapted = answer(summary="Tech Lead building APIs.")

    assert issues(adapted) == [
        warning(
            "seniority_claim",
            "summary",
            '"Tech Lead" is in no role nor in your headline.',
            "Tech Lead",
        )
    ]


def test_a_level_a_role_states() -> None:
    job = replace(API_JOB, role="Desarrolladora Semi-Senior")
    facts = replace(FACTS, experiences=(job, QA_JOB))

    assert issues(answer(headline="Semi-Senior Backend Developer"), facts) == []
    # A semi-senior is not a senior.
    assert [issue.code for issue in issues(answer(headline="Senior Dev"), facts)] == [
        "seniority_claim"
    ]


def test_an_empty_summary_has_no_issues() -> None:
    assert issues(answer(summary="")) == []


# Translations


def translations(*pairs: tuple[str, str]) -> list[dict[str, str]]:
    return [{"original": original, "translation": text} for original, text in pairs]


def test_a_translation_that_names_another_technology() -> None:
    adapted = answer(translations=translations(("Java", "Kotlin")))

    assert issues(adapted) == [
        blocking(
            "undeclared_tech", "translation:Java", 'Kotlin is not in "Java".', "Kotlin"
        )
    ]


def test_a_translation_that_changes_a_number() -> None:
    original = "inglés (profesional, dos años)"
    adapted = answer(
        translations=translations((original, "English (professional, 5 years)"))
    )

    assert issues(adapted) == [
        blocking(
            "invented_number",
            f"translation:{original}",
            f'5 is not in "{original}".',
            "5",
        )
    ]


def test_a_translation_of_no_fact_changes_nothing() -> None:
    adapted = answer(translations=translations(("Nada", "Kotlin for 5 years")))

    assert issues(adapted) == []


def test_translations_are_not_checked_in_the_language_of_the_facts() -> None:
    adapted = answer(
        summary="Desarrolladora con 2 años de experiencia construyendo APIs.",
        translations=translations(("Java", "Kotlin")),
    )

    assert issues(adapted, language="es") == []


# The report


def test_a_report_with_only_warnings_is_ok() -> None:
    report = ValidationReport((warning("duplicate_bullet", "exp:3", "Twice."),))

    assert report.ok


def test_a_report_with_something_blocking_is_not_ok() -> None:
    report = ValidationReport(
        (
            warning("duplicate_bullet", "exp:3", "Twice."),
            blocking(
                "invented_number", "exp:1", "60 is not in the original bullet.", "60"
            ),
        )
    )

    assert not report.ok


def test_issues_come_in_the_order_of_the_resume() -> None:
    adapted = answer(
        headline="Senior Developer",
        summary="Developer with 4 years of experience.",
        experiences=[entry(2, ("exp:4", "Tested 9 mobile apps."))],
        projects=[entry(1, ("proj:1", "Built the cart in Vue."))],
        skills_highlighted=[7],
        translations=translations(("Java", "Kotlin")),
    )

    assert [issue.field for issue in issues(adapted)] == [
        "headline",
        "summary",
        "exp:4",
        "proj:1",
        "skill:7",
        "translation:Java",
    ]


def test_facts_without_a_profile_cannot_be_validated() -> None:
    nobody = FactsBundle(None, (), (), (), (), ())

    with pytest.raises(ValueError, match="profile"):
        validate(answer(), nobody, "en", default_vocabulary(), posting="")


# Why the user wants the job


def test_what_neither_the_facts_nor_the_posting_say_in_the_reason() -> None:
    adapted = answer(interest="I ran Kubernetes for 7 years.")

    assert issues(adapted, posting="We need 5 years of Terraform.") == [
        blocking(
            "invented_number", "interest", "7 appears nowhere in your facts.", "7"
        ),
        blocking(
            "undeclared_tech",
            "interest",
            "Kubernetes appears nowhere in your facts.",
            "Kubernetes",
        ),
    ]


# "I have 5 years of Kubernetes" and "you run 5 clusters of Kubernetes" name the
# same: only the user can tell one from the other.
@pytest.mark.parametrize(
    "posting", ["We need 5 years of Kubernetes.", "Pedimos cinco años de Kubernetes."]
)
def test_what_only_the_posting_says_in_the_reason_is_worth_a_look(posting: str) -> None:
    adapted = answer(interest="I have 5 years of Kubernetes.")

    assert issues(adapted, posting=posting) == [
        warning(
            "only_in_posting",
            "interest",
            f"{found} is in the posting and not in your facts:"
            " check that you say it of them, not of yourself.",
            found,
        )
        for found in ["5", "Kubernetes"]
    ]


# "once" is 11 in Spanish, and "ten" is 10 in English.
@pytest.mark.parametrize(
    ("posting", "found"),
    [
        ("We deploy to all of the regions at once.", "11"),
        ("Ten en cuenta que es para la oficina.", "10"),
        # It names Laravel, which is written in PHP, and not PHP.
        ("You build the shop with Laravel.", "PHP"),
    ],
)
def test_what_the_posting_does_not_say_is_not_said_to_be_there(
    posting: str, found: str
) -> None:
    adapted = answer(interest=f"I know {found}.")

    (issue,) = issues(adapted, posting=posting)

    assert (issue.severity, issue.found) == ("blocking", found)


def test_the_posting_excuses_nothing_that_is_printed() -> None:
    adapted = answer(summary="Developer with 5 years of Kubernetes.")

    found = issues(adapted, posting="We need 5 years of Kubernetes.")

    assert [(i.severity, i.field, i.found) for i in found] == [
        ("blocking", "summary", "5"),
        ("blocking", "summary", "Kubernetes"),
    ]
