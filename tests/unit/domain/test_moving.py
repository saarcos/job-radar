import pytest

from jobradar.domain.entities import SearchProfile
from jobradar.domain.moving import helps_to_move, is_within_reach

# As the companies wrote them, on 2026-12-28.
ANTHROPIC = (
    "**Visa sponsorship:** We do sponsor visas! However, we aren't able to"
    " successfully sponsor visas for every role and every candidate."
)


def profile(*levels) -> SearchProfile:
    return SearchProfile((), (), (), levels, (), 60, "EC", frozenset(), (), None)


@pytest.mark.parametrize(
    "text",
    [
        ANTHROPIC,
        "Visa sponsorship: We sponsor visas. While we can't guarantee success for"
        " every candidate or role, we're committed to the visa process.",
        "We can sponsor visas to Germany; for any other country, you need to have"
        " existing right to work.",
        "Docker considers visa sponsorship on a case-by-case basis.",
        "We use a hybrid work model and offer relocation assistance to new employees.",
        "We offer relocation support. An offer may be conditioned on receiving"
        " technology without sponsorship for an export license.",
        "Relocation support. All are welcome regardless of citizenship.",
    ],
)
def test_it_helps_whoever_is_abroad(text):
    assert helps_to_move(text)


@pytest.mark.parametrize(
    "text",
    [
        None,
        "We build our API with Python.",
        "Act as a technical sponsor for customers. We offer dental and vision.",
        "Please note that visa sponsorship is not available for this position.",
        "Visa sponsorship: Not available for this role.",
        "This position is not eligible for relocation assistance.",
        "This position is generally not eligible for new visa sponsorship.",
        "Relocation support. We do not sponsor visas for this position.",
        "Relocation support.\n\nApplicant must be a (i) U.S. citizen or national.",
        "Relocation support. Restricted to US citizens or lawful permanent residents.",
        "Relocation support. You'll need a valid right to work authorization.",
        "Relocation support. Applicants must be legally authorized to work in Japan.",
    ],
)
def test_it_does_not_help_or_does_not_say(text):
    assert not helps_to_move(text)


@pytest.mark.parametrize(
    ("title", "reached"),
    [
        ("Software Engineer", True),
        ("Member of Technical Staff", True),
        ("Semi Senior Developer", True),
        ("Senior Software Engineer", False),
        ("Sr. Security Engineer", False),
        ("Staff Engineer", False),
        ("Senior Member of Technical Staff", False),
        ("Engineering Manager", False),
    ],
)
def test_the_level_that_a_title_names(title, reached):
    assert is_within_reach(title, None, profile("junior", "semi_senior")) is reached
    assert is_within_reach(title, None, profile())


@pytest.mark.parametrize(
    ("levels", "years", "reached"),
    [
        (("junior",), 2, True),
        (("junior",), 3, False),
        (("junior", "semi_senior"), 4, True),
        (("junior", "semi_senior"), 5, False),
        (("semi_senior", "senior"), 9, True),
        ((), 9, True),
    ],
)
def test_the_years_that_a_level_reaches(levels, years, reached):
    text = f"At least {years} years of experience."

    assert is_within_reach("Engineer", text, profile(*levels)) is reached
