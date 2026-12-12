from dataclasses import replace
from datetime import UTC, datetime

import pytest

from jobradar.domain.entities import JobData
from jobradar.domain.merge import merge_by_priority
from jobradar.domain.region import WORLDWIDE, Eligibility

PRIORITY = {"getonboard": 0, "weworkremotely": 1}

POSTED = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
EXPIRES = datetime(2026, 12, 31, 17, 0, 25, tzinfo=UTC)
CHILE = Eligibility(countries=frozenset({"CL"}))


def getonboard(**fields) -> JobData:
    base = JobData(
        company="Acme",
        title="Backend Engineer",
        url="https://www.getonbrd.com/jobs/acme-backend",
        description_md="Descripción de Get on Board",
        region_hint="Remote",
        eligibility=CHILE,
        remote_modality="fully_remote",
        salary_raw="3000 - 4000",
        posted_at=POSTED,
        expires_at=None,
        language="es",
        seniority_hint="senior",
        applications_count=3,
        source_slug="getonboard",
    )
    return replace(base, **fields)


def weworkremotely(**fields) -> JobData:
    base = JobData(
        company="Acme",
        # Same canonical key as Get on Board's: "(Remote)" is decoration.
        title="Backend Engineer (Remote)",
        url="https://weworkremotely.com/remote-jobs/acme-backend-engineer",
        description_md="We Work Remotely description",
        region_hint="Anywhere in the World",
        eligibility=WORLDWIDE,
        remote_modality=None,
        salary_raw=None,
        posted_at=datetime(2026, 11, 2, 9, 0, tzinfo=UTC),
        expires_at=EXPIRES,
        language="en",
        seniority_hint=None,
        applications_count=None,
        source_slug="weworkremotely",
    )
    return replace(base, **fields)


def test_central_fields_come_together_from_the_best_source():
    # Get on Board gives no description and We Work Remotely does: the
    # description still comes from Get on Board, with its title and url.
    best = getonboard(description_md=None)

    [merged] = merge_by_priority([best, weworkremotely()], PRIORITY)

    assert merged.company == "Acme"
    assert merged.title == "Backend Engineer"
    assert merged.url == "https://www.getonbrd.com/jobs/acme-backend"
    assert merged.description_md is None
    assert merged.language == "es"
    assert merged.posted_at == POSTED
    assert merged.source_slug == "getonboard"


def test_sparse_fields_take_the_first_non_null_value_by_priority():
    [merged] = merge_by_priority([getonboard(), weworkremotely()], PRIORITY)

    # Only We Work Remotely publishes it.
    assert merged.expires_at == EXPIRES
    # Both publish it: Get on Board comes first.
    assert merged.region_hint == "Remote"
    # Only Get on Board publishes these.
    assert merged.applications_count == 3
    assert merged.seniority_hint == "senior"
    assert merged.remote_modality == "fully_remote"
    assert merged.salary_raw == "3000 - 4000"


# Where applicants may be travels with region_hint, not with the description:
# it is whatever the first source that says it says.
@pytest.mark.parametrize(
    ("best", "expected"),
    [(getonboard(), CHILE), (getonboard(eligibility=None), WORLDWIDE)],
)
def test_eligibility_comes_from_the_first_source_that_declares_it(best, expected):
    [merged] = merge_by_priority([best, weworkremotely()], PRIORITY)

    assert merged.eligibility == expected


def test_a_sparse_field_no_source_publishes_stays_none():
    [merged] = merge_by_priority(
        [getonboard(salary_raw=None), weworkremotely()], PRIORITY
    )

    assert merged.salary_raw is None


@pytest.mark.parametrize(
    ("priority", "winner"),
    [
        ({"getonboard": 0, "weworkremotely": 1}, "getonboard"),
        ({"getonboard": 1, "weworkremotely": 0}, "weworkremotely"),
    ],
)
def test_priority_comes_from_the_mapping_not_from_the_list_order(priority, winner):
    # We Work Remotely comes first in the list both times.
    [merged] = merge_by_priority([weworkremotely(), getonboard()], priority)

    assert merged.source_slug == winner


def test_within_one_source_the_first_posting_wins_whole():
    # Two postings of one source with the same key: the second one lends
    # nothing, not even a field the first one lacks.
    first = getonboard(applications_count=None)
    second = getonboard(
        url="https://www.getonbrd.com/jobs/acme-backend-2", applications_count=8
    )

    assert merge_by_priority([first, second], PRIORITY) == [first]


def test_postings_with_different_keys_stay_apart_in_order_of_arrival():
    frontend = getonboard(title="Frontend Engineer")
    backend = weworkremotely()

    merged = merge_by_priority([frontend, backend], PRIORITY)

    assert [(job.title, job.source_slug) for job in merged] == [
        ("Frontend Engineer", "getonboard"),
        ("Backend Engineer (Remote)", "weworkremotely"),
    ]
