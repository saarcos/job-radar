"""The words a new search offers, from made-up facts."""

from dataclasses import replace

from jobradar.application.suggest_words import (
    RoleWords,
    WordSuggestions,
    suggestions_for,
)
from jobradar.domain.facts import Experience, FactsBundle, Profile, Project, Skill
from jobradar.domain.role_words import Role
from jobradar.domain.tech_vocabulary import default_vocabulary

ROLES = (
    Role("Backend", ("backend", "back-end")),
    Role("Full-stack", ("full-stack", "full stack")),
    Role("QA", ("QA", "tester")),
)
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
    headline="Full-Stack Developer",
    location="Lima, Perú",
    email="ana@example.com",
    phone=None,
    links=(),
    facts_language="en",
    summary=None,
)


def job(role: str, *stack: str) -> Experience:
    return Experience(
        id=1,
        role=role,
        company="Acme",
        location=None,
        start_date="2023-01",
        end_date=None,
        stack=stack,
        bullets=(),
    )


def project(*stack: str) -> Project:
    return Project(
        id=1,
        name="Split",
        kind=None,
        repo_url=None,
        live_url=None,
        stack=stack,
        bullets=(),
    )


def skills(*names: str) -> tuple[Skill, ...]:
    return tuple(Skill(number, "Tools", name) for number, name in enumerate(names))


def suggest(facts: FactsBundle) -> WordSuggestions:
    return suggestions_for(facts, ROLES, default_vocabulary())


def test_without_facts_every_role_is_offered_and_none_marked():
    assert suggest(NOTHING) == WordSuggestions(
        titles=[],
        roles=[
            RoleWords("Backend", False, ["backend", "back-end"]),
            RoleWords("Full-stack", False, ["full-stack", "full stack"]),
            RoleWords("QA", False, ["QA", "tester"]),
        ],
        technologies=[],
    )


def test_the_titles_are_the_headline_and_then_each_job_once():
    facts = replace(
        NOTHING,
        profile=PROFILE,
        experiences=(
            job("Support engineer"),
            job("full-stack developer"),
            job("Support Engineer"),
        ),
    )

    assert suggest(facts).titles == ["Full-Stack Developer", "Support engineer"]


def test_a_title_of_more_than_five_words_is_not_offered():
    # It is a phrase: as a whole, almost no posting says it.
    facts = replace(
        NOTHING,
        profile=replace(
            PROFILE, headline="Backend developer building payments for retail"
        ),
        experiences=(job("Backend developer for retail payments"),),
    )

    assert suggest(facts).titles == ["Backend developer for retail payments"]


def test_a_title_that_is_a_word_of_a_role_is_offered_only_in_the_role():
    facts = replace(NOTHING, profile=replace(PROFILE, headline="Back-End"))

    assert suggest(facts).titles == []


def test_the_roles_marked_are_those_of_the_headline_and_of_the_first_job():
    facts = replace(
        NOTHING,
        profile=PROFILE,
        experiences=(job("Backend developer"), job("QA tester")),
    )

    marked = [role.name for role in suggest(facts).roles if role.marked]

    assert marked == ["Backend", "Full-stack"]


def test_without_a_profile_the_first_job_still_marks_its_role():
    facts = replace(NOTHING, experiences=(job("QA analyst"),))

    marked = [role.name for role in suggest(facts).roles if role.marked]

    assert marked == ["QA"]


def test_technologies_come_from_skills_and_then_stacks_by_their_printed_name():
    facts = replace(
        NOTHING,
        experiences=(job("Developer", "FastAPI", "python 3.12"),),
        projects=(project("Odoo", "postgres"),),
        skills=skills("Python", "Spanish (native)", "Teamwork"),
    )

    # What the vocabulary does not know is offered only from a stack: there it
    # is a technology, and in skills it may be anything.
    assert suggest(facts).technologies == ["Python", "FastAPI", "Odoo", "PostgreSQL"]


def test_a_technology_that_is_also_a_common_word_goes_by_its_longest_name():
    facts = replace(
        NOTHING,
        experiences=(job("Developer", "Go", "Spring", "Node", "C", "R", "Rust"),),
    )

    # The filter ignores case: "go" is in any text. One or two letters are
    # too common to offer at all.
    assert suggest(facts).technologies == ["Golang", "Spring Boot", "Node.js", "Rust"]


def test_a_word_is_offered_once_across_the_groups():
    facts = replace(
        NOTHING,
        profile=replace(PROFILE, headline="Odoo"),
        experiences=(job("Developer", "Odoo", "Tester"),),
    )

    suggestions = suggest(facts)

    assert (suggestions.titles, suggestions.technologies) == (["Odoo", "Developer"], [])
