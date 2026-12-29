"""What is weak depends on whose profile and resume it is: several people here."""

from dataclasses import replace

import pytest

from jobradar.domain.facts import FactsBundle, Skill
from jobradar.domain.match import TechOnFile
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.weak_match import is_weak
from tests.unit.domain.test_prefilter import posting, profile

NOTHING = FactsBundle(None, (), (), (), (), ())


def knows(*names: str) -> TechOnFile:
    skills = tuple(Skill(n, "Skills", name) for n, name in enumerate(names))
    return TechOnFile(replace(NOTHING, skills=skills), default_vocabulary())


WEB = knows("React", "Python")
OPS = knows("Kubernetes", "Terraform", "AWS")
OPS_JOB = posting(
    title="DevOps Engineer",
    description_md="Kubernetes, Terraform, AWS and Python. 5+ years of experience.",
)


def test_the_same_posting_is_weak_for_one_resume_and_not_for_another():
    asks = profile(min_tech_match=40)

    assert is_weak(OPS_JOB, asks, WEB)
    assert not is_weak(OPS_JOB, asks, OPS)


def test_a_field_is_only_another_one_for_the_profile_that_says_so():
    assert is_weak(OPS_JOB, profile(beginner_keywords=("devops",)), OPS)
    assert not is_weak(OPS_JOB, profile(beginner_keywords=("frontend",)), OPS)


def test_a_field_is_read_in_the_title_and_not_in_the_text():
    helps = posting(description_md="You will work with the DevOps team.")

    assert not is_weak(helps, profile(beginner_keywords=("devops",)), WEB)


def test_nothing_is_weak_if_the_profile_asks_for_nothing():
    assert not is_weak(OPS_JOB, profile(), WEB)


@pytest.mark.parametrize(
    "asks", [{"min_tech_match": 40}, {"beginner_keywords": ("devops",)}]
)
def test_one_for_beginners_is_shown_to_whoever_would_take_it(asks):
    junior = replace(OPS_JOB, description_md="Terraform. 1+ years of experience.")

    assert not is_weak(junior, profile(**asks), WEB)
    assert not is_weak(junior, profile(seniority_levels=("junior",), **asks), WEB)
    # Someone who looks only for senior jobs does not want one of a beginner.
    assert is_weak(junior, profile(seniority_levels=("senior",), **asks), WEB)


@pytest.mark.parametrize(("percentage", "weak"), [(40, False), (41, True)])
def test_the_percentage_itself_is_enough(percentage, weak):
    # Two of five.
    five = posting(description_md="React, Python, Ruby, Vue and Redis.")

    assert is_weak(five, profile(min_tech_match=percentage), WEB) is weak


@pytest.mark.parametrize(
    ("on_file", "text"),
    [
        (WEB, "You write clearly and ask why."),
        (WEB, None),
        (TechOnFile(NOTHING, default_vocabulary()), "Ruby and Vue."),
        # A resume of another trade: everything would be weak.
        (knows("Negotiation", "Public speaking"), "Ruby and Vue."),
    ],
    ids=["names none", "no text", "no resume", "none on file"],
)
def test_it_is_not_weak_if_there_is_nothing_to_compare(on_file, text):
    asks = profile(min_tech_match=100)

    assert not is_weak(posting(description_md=text), asks, on_file)
