import pytest

from jobradar.domain.region import WORLDWIDE, Eligibility, allows

ECUADOR = "EC"
ECUADOR_REGIONS = frozenset({"latam", "south_america", "americas"})


def test_a_posting_that_says_nothing_about_location_is_allowed():
    assert allows(None, ECUADOR, ECUADOR_REGIONS)


def test_a_worldwide_posting_is_allowed():
    assert allows(WORLDWIDE, ECUADOR, ECUADOR_REGIONS)


def test_a_posting_open_to_the_users_country_is_allowed():
    eligibility = Eligibility(countries=frozenset({"CL", "EC", "PE"}))

    assert allows(eligibility, ECUADOR, ECUADOR_REGIONS)


def test_a_posting_open_only_to_other_countries_is_not_allowed():
    eligibility = Eligibility(countries=frozenset({"US"}))

    assert not allows(eligibility, ECUADOR, ECUADOR_REGIONS)


def test_a_posting_open_to_one_of_the_users_regions_is_allowed():
    eligibility = Eligibility(regions=frozenset({"latam"}))

    assert allows(eligibility, ECUADOR, ECUADOR_REGIONS)


def test_a_posting_open_only_to_other_regions_is_not_allowed():
    eligibility = Eligibility(regions=frozenset({"north_america"}))

    assert not allows(eligibility, ECUADOR, ECUADOR_REGIONS)


# A real Get on Board posting on 2026-12-11: residents of four countries or
# of Central America.
@pytest.mark.parametrize(
    ("country", "regions", "expected"),
    [
        ("EC", frozenset(), True),
        ("GT", frozenset({"central_america", "latam"}), True),
        ("US", frozenset({"north_america", "americas"}), False),
    ],
)
def test_the_countries_and_regions_of_a_posting_add_up(country, regions, expected):
    eligibility = Eligibility(
        regions=frozenset({"central_america"}),
        countries=frozenset({"AR", "CL", "EC", "PE"}),
    )

    assert allows(eligibility, country, regions) is expected


def test_a_country_does_not_imply_its_regions():
    # Whoever lives in Ecuador but lists no region is not taken to be in latam:
    # the profile says which regions apply, the code does not guess them.
    eligibility = Eligibility(regions=frozenset({"latam"}))

    assert not allows(eligibility, ECUADOR, frozenset())


def test_a_profile_that_says_nothing_about_location_allows_everything():
    eligibility = Eligibility(countries=frozenset({"US"}))

    assert allows(eligibility, None, frozenset())
