"""Whether a posting takes the user's country, on sentences of real postings."""

import pytest

from jobradar.domain.places import (
    PlaceMark,
    default_places,
    parse_places,
    place_mark,
)
from jobradar.domain.region import REGIONS, WORLDWIDE, Eligibility

LATAM = ("latam", "south_america")


def posting(line: str, *paragraphs: str) -> str:
    return "\n\n".join([f"**Headquarters:** {line}", *paragraphs])


def mark(line: str, *paragraphs: str, country="EC", regions=LATAM) -> PlaceMark | None:
    return place_mark(posting(line, *paragraphs), WORLDWIDE, country, regions)


# The line


@pytest.mark.parametrize(
    ("line", "places"),
    [
        ("Remote - USA", ("United States",)),
        ("-REMOTE, USA-", ("United States",)),
        ("San Francisco, CA or Remote (U.S.)", ("United States",)),
        ("US or Canada - Remote", ("Canada", "United States")),
        ("Portland, OR, or Remote within Canada or US", ("Canada", "United States")),
        ("Remote Canada | Remote United States", ("Canada", "United States")),
        ("Remote - New York; Remote - Ohio", ("United States",)),
        ("Remote - New Mexico", ("United States",)),
        ("PHL - Remote", ("Philippines",)),
        ("Remote Roles - EMEA", ("EMEA",)),
        ("Northeast Asia (Remote)", ("Asia",)),
        ("Remoto, España", ("Spain",)),
    ],
)
def test_a_line_that_ties_remote_to_other_places_says_no(line, places):
    assert mark(line) == PlaceMark("no", places, line)


@pytest.mark.parametrize(
    "line",
    [
        "United States | Remote",
        "Remote; London, United Kingdom",
        "Toronto, Canada, or Remote",
        "US / Remote",
        "Remote - US | Remote",
    ],
)
def test_a_line_where_remote_stands_alone_is_to_be_checked(line):
    found = mark(line)

    assert found is not None
    assert (found.verdict, found.quote) == ("check", line)


@pytest.mark.parametrize(
    "line",
    [
        "Worldwide",
        "Ecuador (Remote)",
        "UNITED STATES - Remote, EMEA - Remote, LATAM - Remote",
        "Remote - Americas",
    ],
)
def test_a_line_that_names_the_users_place_is_open(line):
    found = mark(line)

    assert found is not None
    assert (found.verdict, found.quote) == ("open", line)


@pytest.mark.parametrize(
    "line", ["New York, NY", "Remote", "Sweden", "Seattle, WA, or Remote"]
)
def test_a_line_that_says_nothing_of_where_they_hire_has_no_mark(line):
    assert mark(line) is None


def test_the_line_ends_where_it_ends():
    assert mark("Remote", "Our clients are in Canada.") is None


# The text opens the door


@pytest.mark.parametrize(
    "sentence",
    [
        "This role is remote in the United States, Canada, or some countries in"
        " South America.",
        "Remote: work from anywhere, anytime.",
        "We are hiring candidates based in Latin America.",
        "We hire in Ecuador and in Peru.",
    ],
)
def test_a_sentence_that_takes_the_users_place_wins_over_the_line(sentence):
    text = ("About us.", sentence, "You must be based in the United States.")

    assert mark("Remote (U.S.)", *text) == PlaceMark(
        "open", ("United States",), sentence
    )


def test_the_marks_of_markdown_are_not_in_the_quote():
    found = mark("Remote, US", "- **Location:** This role is _remote_ in Ecuador.")

    assert found is not None
    assert found.quote == "Location: This role is remote in Ecuador."


@pytest.mark.parametrize(
    "sentence",
    [
        "Although we're headquartered in San Francisco, we have presence throughout"
        " South America.",
        "You can apply to work remotely in any country in which we have a physical"
        " presence.",
        "We are not able to hire candidates based in Ecuador.",
        "The salary for candidates located in South America is lower.",
        "Millions of developers worldwide work with us.",
        "You can work from anywhere in the US.",
        "Work From Anywhere: work from anywhere in the world 4 weeks each year.",
    ],
)
def test_naming_the_users_place_is_not_enough_to_open(sentence):
    found = mark("Remote - United States", sentence)

    assert found is not None
    assert found.verdict != "open"


# The text closes it


@pytest.mark.parametrize(
    ("line", "sentence"),
    [
        ("Remote - India", "This role will be remote, and based in India - Karnataka."),
        (
            "Canada (Remote)",
            "This is a remote position only open to candidates in Canada.",
        ),
        ("Remote Canada", "This role is open only to candidates residing in Ontario."),
        ("US - Remote", "This role is remote within the United States."),
        ("Remote - USA", "This is a Remote (United States) role."),
        ("Remote - US", "You must currently be located in the US."),
        ("Remote United Kingdom", "Fully remote within the UK."),
        ("Remote - Ireland", "This role will be remote from Ireland."),
        ("United States (Remote)", "Location: Based remotely in the United States."),
        (
            "Remote - US",
            "This is a remote role, open to candidates in the U.S. or Canada.",
        ),
        (
            "PHL - Remote",
            "This is a full-time remote position based in the Philippines.",
        ),
        (
            "Remote - US",
            "By our customer's rules, you must perform work while located"
            " within the United States.",
        ),
        ("Remote Canada", "We are only hiring in the following provinces: Ontario."),
        ("Seattle, WA, US; Remote, US", "US based applicants only"),
        (
            "US Remote",
            "This is an all-remote team and we are looking for someone located in the"
            " U.S.",
        ),
    ],
)
def test_a_sentence_that_limits_the_place_says_no(line, sentence):
    found = mark(line, "About us.", sentence)

    assert found is not None
    assert (found.verdict, found.quote) == ("no", sentence)


@pytest.mark.parametrize(
    "sentence",
    [
        "We would be interested in applications from Germany, UK, Ireland and Spain.",
        "You will work remotely for a US-based customer.",
        "We do not offer visa sponsorship in the United States.",
        "This role will be remote, but is not eligible to be hired in California.",
        "Applicants in the United States are protected by equal opportunity laws.",
        "The team is based in the US and must work with Canada.",
        "Join us: you must be located near us.",
        "Benefits for people who must live in the United States.",
    ],
)
def test_what_does_not_limit_the_place_is_still_to_be_checked(sentence):
    found = mark("United States | Remote", sentence)

    assert found is not None
    assert found.verdict == "check"


@pytest.mark.parametrize(
    "sentence",
    [
        "While candidates in the listed locations are encouraged, candidates in other"
        " locations will be considered.",
        "You can work in any country in which we have a physical presence.",
        "If you are applying from a different location than listed above, your"
        " recruiter will discuss your pay range.",
    ],
)
@pytest.mark.parametrize("text", [(), ("You must be based in the United States.",)])
def test_a_door_left_ajar_keeps_it_from_saying_no(text, sentence):
    found = mark("Remote, US", *text, sentence)

    assert found is not None
    assert found.verdict == "check"


# When there is nothing to say


def test_a_profile_without_a_country_has_no_marks():
    assert mark("Remote - USA", country=None) is None


def test_the_countries_of_the_feed_are_enough():
    listed = Eligibility(countries=frozenset({"US"}))

    assert place_mark(posting("Remote - USA"), listed, "EC", LATAM) is None
    assert place_mark(posting("Remote - USA"), None, "EC", LATAM) is None


@pytest.mark.parametrize("text", [None, "", "We are remote in the United States."])
def test_a_posting_without_the_line_has_no_mark(text):
    assert place_mark(text, WORLDWIDE, "EC", LATAM) is None


def test_the_same_posting_is_read_for_each_user():
    text = posting("Remote - USA")

    marks = [place_mark(text, WORLDWIDE, country, ()) for country in ("EC", "US")]

    assert [found and found.verdict for found in marks] == ["no", "open"]


# The file


@pytest.mark.parametrize("region", [r for r in REGIONS if r != "worldwide"])
def test_every_region_a_profile_can_have_is_in_some_name(region):
    lines = ("Americas", "Latin America", "North America", "EMEA", "APAC")
    marks = [mark(f"Remote - {line}", regions=(region,)) for line in lines]

    assert "open" in [found.verdict for found in marks if found]


@pytest.mark.parametrize(
    ("toml", "error"),
    [
        ('[countries]\nUS = []', "US has no name"),
        ('[countries]\nUS = ["A"]\nCA = ["a"]', "'a' names both US and CA"),
        ('[parts]\nXX = ["Somewhere"]', "XX is not a country of the file"),
        ('[[region]]\nnames = ["Mars"]\nregions = ["mars"]', "unknown regions: mars"),
    ],
)  # fmt: skip
def test_a_file_with_a_mistake_is_refused(toml, error):
    with pytest.raises(ValueError, match=error):
        parse_places(toml)


# A country by its name


@pytest.mark.parametrize(
    ("name", "code"),
    [
        ("Ecuador", "EC"),
        ("méxico", "MX"),
        ("Atlantis", None),
        # A region is not a country, and a name inside a text is not the text.
        ("Latin America", None),
        ("Remote in Ecuador", None),
    ],
)
def test_country_named(name, code):
    assert default_places().country_named(name) == code
