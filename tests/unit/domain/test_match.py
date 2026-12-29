"""What a posting asks for, against made-up facts."""

from dataclasses import replace

from jobradar.domain.facts import (
    Bullet,
    Experience,
    FactsBundle,
    Profile,
    Project,
    Skill,
)
from jobradar.domain.match import Match, TechOnFile
from jobradar.domain.tech_vocabulary import default_vocabulary

NOTHING = FactsBundle(
    profile=None,
    experiences=(),
    projects=(),
    education=(),
    skills=(),
    certifications=(),
)
PROFILE = Profile(
    full_name="Ana Pérez",
    headline="Desarrolladora Backend",
    location="Lima, Perú",
    email="ana@example.com",
    phone=None,
    links=(),
    facts_language="es",
    summary=None,
)
JOB = Experience(
    id=1,
    role="Desarrolladora Backend",
    company="Acme",
    location=None,
    start_date="2023-01",
    end_date=None,
    stack=("FastAPI", "Odoo"),
    bullets=(Bullet(1, "Llevé los reportes a Redis."),),
)
SHOP = Project(
    id=1,
    name="Tienda",
    kind=None,
    repo_url=None,
    live_url=None,
    stack=("React",),
    bullets=(),
)
FACTS = replace(
    NOTHING,
    profile=PROFILE,
    experiences=(JOB,),
    projects=(SHOP,),
    skills=(Skill(1, "Herramientas", "Docker"),),
)


def found(text: str, *, company: str = "Globex", facts: FactsBundle = FACTS):
    return TechOnFile(facts, default_vocabulary()).match(company, text)


def test_splits_what_the_posting_names_in_the_order_it_names_it() -> None:
    assert found("Kubernetes, Docker, AWS and React.") == Match(
        on_file=("Docker", "React"), not_on_file=("Kubernetes", "AWS")
    )


def test_a_technology_is_on_file_wherever_the_facts_name_it() -> None:
    # In a stack, implied by one, in a bullet, in the skills, and one that only
    # the user's stack knows.
    asked = "FastAPI, Python, Redis, Docker, Odoo"

    assert found(asked) == Match(
        on_file=("FastAPI", "Python", "Redis", "Docker", "Odoo"), not_on_file=()
    )


def test_each_technology_counts_once_by_its_own_name() -> None:
    assert found("Postgres, PostgreSQL and more postgres") == Match(
        on_file=(), not_on_file=("PostgreSQL",)
    )


def test_what_a_technology_implies_is_not_asked_for() -> None:
    # Django implies Python, which the posting does not name.
    assert found("Django") == Match(on_file=(), not_on_file=("Django",))


def test_a_company_does_not_ask_for_itself() -> None:
    assert found("GitLab runs on Docker", company="GitLab") == Match(
        on_file=("Docker",), not_on_file=()
    )
    assert found("GitLab is all we make", company="GitLab Inc.") is None


def test_there_is_none_if_the_posting_names_no_technology() -> None:
    assert found("You will lead C-level conversations") is None


def test_there_is_none_without_facts() -> None:
    assert found("Docker", facts=NOTHING) is None


def test_facts_without_a_profile_count() -> None:
    assert found("React", facts=replace(FACTS, profile=None)) == Match(
        on_file=("React",), not_on_file=()
    )


def test_facts_that_name_no_technology_match_nothing() -> None:
    assert found("React", facts=replace(NOTHING, profile=PROFILE)) == Match(
        on_file=(), not_on_file=("React",)
    )


def test_whoever_writes_css_has_html_on_file() -> None:
    facts = replace(NOTHING, skills=(Skill(1, "Web", "Tailwind"),))

    assert found("HTML and CSS.", facts=facts) == Match(("HTML", "CSS"), ())
