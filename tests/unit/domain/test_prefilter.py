from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest

from jobradar.domain.entities import SearchProfile, StoredPosting
from jobradar.domain.prefilter import Rejection, matches, reasons
from jobradar.domain.region import Eligibility

NOW = datetime(2026, 12, 11, 12, 0, tzinfo=UTC)

# The values migration 004 seeds: every rule that depends on the user is off.
SEEDED = SearchProfile(
    include_keywords=(),
    exclude_keywords=(),
    exclude_seniority=(),
    seniority_levels=(),
    languages=(),
    max_age_days=60,
    country=None,
    regions=frozenset(),
    beginner_keywords=(),
    min_tech_match=None,
)


def posting(**fields) -> StoredPosting:
    base = StoredPosting(
        id=1,
        company="Acme",
        title="Backend Engineer",
        description_md="We build our API with Python and FastAPI.",
        posted_at=NOW - timedelta(days=5),
        expires_at=None,
        eligibility=None,
        seniority_hint=None,
        language="en",
        status="new",
        applied=False,
    )
    return replace(base, **fields)


def profile(**fields) -> SearchProfile:
    return replace(SEEDED, **fields)


# Freshness


def test_a_future_expiry_beats_an_old_publication_date():
    # We Work Remotely keeps the original pubDate when a posting is renewed:
    # 88 days old in the feed, still open.
    old_but_running = posting(
        posted_at=NOW - timedelta(days=88), expires_at=NOW + timedelta(days=20)
    )

    assert matches(old_but_running, SEEDED, NOW)


def test_an_expired_posting_is_left_out_even_if_recent():
    expired = posting(
        posted_at=NOW - timedelta(days=1), expires_at=NOW - timedelta(days=1)
    )

    assert reasons(expired, SEEDED, NOW) == [
        Rejection("freshness", "expired on 2026-12-10")
    ]


def test_a_posting_expiring_right_now_is_left_out():
    # The same boundary as the veto on closing: only a future expiry counts.
    assert not matches(posting(expires_at=NOW), SEEDED, NOW)


def test_without_expiry_a_posting_older_than_the_maximum_is_left_out():
    old = posting(posted_at=NOW - timedelta(days=61))

    assert reasons(old, SEEDED, NOW) == [Rejection("freshness", "posted 61 days ago")]


@pytest.mark.parametrize("days", [59, 60])
def test_without_expiry_a_posting_up_to_the_maximum_is_kept(days):
    assert matches(posting(posted_at=NOW - timedelta(days=days)), SEEDED, NOW)


def test_a_posting_without_dates_is_kept():
    assert matches(posting(posted_at=None, expires_at=None), SEEDED, NOW)


# Region


def test_a_posting_open_elsewhere_is_left_out():
    north_america = Eligibility(
        regions=frozenset({"north_america"}), countries=frozenset({"US", "CA"})
    )
    ecuador = profile(country="EC", regions=frozenset({"latam", "americas"}))

    assert reasons(posting(eligibility=north_america), ecuador, NOW) == [
        Rejection("region", "open to north_america, CA, US")
    ]


def test_a_posting_without_location_data_passes_any_profile():
    ecuador = profile(country="EC", regions=frozenset({"latam"}))

    assert matches(posting(eligibility=None), ecuador, NOW)


def test_the_region_rule_is_off_for_a_profile_without_location():
    usa_only = Eligibility(countries=frozenset({"US"}))

    assert matches(posting(eligibility=usa_only), SEEDED, NOW)


# Status


@pytest.mark.parametrize(
    ("status", "applied", "expected"),
    [
        ("dismissed", False, [Rejection("status", "dismissed")]),
        ("new", True, [Rejection("applied", "applied")]),
        ("seen", False, []),
    ],
)
def test_dismissed_and_applied_postings_are_left_out(status, applied, expected):
    assert reasons(posting(status=status, applied=applied), SEEDED, NOW) == expected


# Seniority published by the source


@pytest.mark.parametrize(
    ("hint", "expected"),
    [
        ("senior", [Rejection("seniority", "senior")]),
        ("semi_senior", []),
        # Most sources publish none: unknown is not a reason to hide it.
        (None, []),
        # Nor is a new level, which no profile can accept yet.
        ("principal", []),
    ],
)
def test_seniority_hint_must_be_one_the_profile_accepts(hint, expected):
    semi_senior = profile(seniority_levels=("semi_senior",))

    assert reasons(posting(seniority_hint=hint), semi_senior, NOW) == expected


def test_seniority_rule_is_off_without_levels():
    assert matches(posting(seniority_hint="senior"), SEEDED, NOW)


# Seniority words in the title

SENIORITY_WORDS = profile(exclude_seniority=("manager", "lider", "lead", "head of"))


@pytest.mark.parametrize(
    ("title", "expected"),
    [
        ("Engineering Manager", [Rejection("title_seniority", "manager")]),
        # Accents do not matter on either side.
        ("Líder Técnico Backend", [Rejection("title_seniority", "lider")]),
        ("Head  of Engineering", [Rejection("title_seniority", "head of")]),
        # Whole words only: "lead" is not in "Leading".
        ("Backend Engineer at a Leading Fintech", []),
    ],
)
def test_a_seniority_word_in_the_title_leaves_a_posting_out(title, expected):
    assert reasons(posting(title=title), SENIORITY_WORDS, NOW) == expected


def test_a_profile_word_with_an_accent_matches_a_title_without_it():
    lider = profile(exclude_seniority=("líder",))

    assert reasons(posting(title="Lider de Proyecto"), lider, NOW) == [
        Rejection("title_seniority", "líder")
    ]


def test_a_seniority_word_in_the_description_does_not_count():
    reporting = posting(description_md="You will report to the engineering manager.")

    assert matches(reporting, SENIORITY_WORDS, NOW)


# Excluded words, in the title only


def test_an_excluded_word_in_the_description_does_not_count():
    no_marketing = profile(exclude_keywords=("marketing",))
    developer = posting(description_md="You will work with the marketing team.")

    assert matches(developer, no_marketing, NOW)


def test_an_excluded_word_in_the_title_leaves_a_posting_out():
    no_marketing = profile(exclude_keywords=("marketing",))

    assert reasons(posting(title="Marketing Engineer"), no_marketing, NOW) == [
        Rejection("excluded_keyword", "marketing")
    ]


# Words the profile looks for

LOOKING_FOR = profile(include_keywords=("react", "python"))
NO_KEYWORD = [Rejection("include_keyword", "none in title or description")]


@pytest.mark.parametrize(
    ("title", "description", "expected"),
    [
        ("Frontend Developer", "We build our app with React.js.", []),
        ("Python Developer", None, []),
        # Whole words only.
        ("Frontend Developer", "A reactive mindset.", NO_KEYWORD),
        # A keyword inside a URL is not a mention.
        ("Developer", "Docs at https://python.org/about and more.", NO_KEYWORD),
        ("Developer", "Docs at www.python.org and more.", NO_KEYWORD),
    ],
)
def test_a_posting_must_mention_a_keyword_the_profile_looks_for(
    title, description, expected
):
    found = posting(title=title, description_md=description)

    assert reasons(found, LOOKING_FOR, NOW) == expected


# Every spelling of a role, as the search screen adds them.
SPELLINGS = profile(
    include_keywords=("backend", "back-end", "back end", "C++", "científico de datos")
)


@pytest.mark.parametrize(
    ("text", "kept"),
    [
        ("Back-End engineer", True),
        ("Back   End engineer", True),
        ("Cientifico de Datos", True),
        ("We write C++ daily", True),
        ("Backends and back-ends", False),
        ("We write C daily", False),
        ("Docs at https://acme.dev/backend and more", False),
    ],
)
def test_any_one_of_many_words_is_enough_and_only_as_a_whole_word(text, kept):
    found = posting(title="Engineer", description_md=text)

    assert matches(found, SPELLINGS, NOW) is kept


# Language


@pytest.mark.parametrize(
    ("language", "expected"),
    [
        ("es", []),
        ("en", [Rejection("language", "en")]),
        (None, [Rejection("language", "undetected")]),
    ],
)
def test_a_posting_must_be_in_a_language_the_profile_reads(language, expected):
    spanish = profile(languages=("es",))

    assert reasons(posting(language=language), spanish, NOW) == expected


# The seeded profile and the order of the reasons


def test_the_seeded_profile_keeps_any_region_title_and_language():
    anything = posting(
        title="Head of Marketing",
        description_md=None,
        eligibility=Eligibility(countries=frozenset({"US"})),
        seniority_hint="expert",
        language=None,
    )

    assert matches(anything, SEEDED, NOW)


def test_reasons_lists_each_failing_rule_once_in_rule_order():
    strict = profile(
        include_keywords=("python",),
        exclude_keywords=("marketing",),
        exclude_seniority=("manager", "lead"),
        seniority_levels=("junior",),
        languages=("es",),
        country="EC",
        regions=frozenset({"latam"}),
    )
    fails_everything = posting(
        title="Marketing Manager Lead",
        description_md="Grow our audience.",
        expires_at=NOW - timedelta(days=1),
        eligibility=Eligibility(countries=frozenset({"US"})),
        seniority_hint="senior",
        language="en",
        status="dismissed",
        applied=True,
    )

    assert [rejection.rule for rejection in reasons(fails_everything, strict, NOW)] == [
        "freshness",
        "region",
        "status",
        "applied",
        "seniority",
        "title_seniority",
        "excluded_keyword",
        "include_keyword",
        "language",
    ]
    assert not matches(fails_everything, strict, NOW)


# matches() against reasons()


def test_an_ignored_rule_does_not_leave_a_posting_out():
    assert matches(posting(status="dismissed"), SEEDED, NOW, ignore=("status",))


# What lists the dismissed postings ignores their status, not the application.
def test_ignoring_the_status_does_not_bring_back_one_already_applied_to():
    applied = posting(status="dismissed", applied=True)

    assert not matches(applied, SEEDED, NOW, ignore=("status",))


def test_the_other_rules_still_apply_when_one_is_ignored():
    dismissed_and_old = posting(status="dismissed", posted_at=NOW - timedelta(days=61))

    assert not matches(dismissed_and_old, SEEDED, NOW, ignore=("status",))


class _Unreadable:
    def __bool__(self):
        raise AssertionError("the description was read")


def test_matches_stops_at_the_first_rule_that_fails():
    # Looking for keywords in descriptions is most of what filtering costs:
    # 1153 postings took 2 s when every rule ran on every posting.
    old = posting(
        posted_at=NOW - timedelta(days=61),
        description_md=_Unreadable(),
    )

    assert not matches(old, profile(include_keywords=("python",)), NOW)
