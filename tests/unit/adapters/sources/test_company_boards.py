import re

import httpx2
import pytest

from jobradar.adapters.sources.ashby import AshbySource
from jobradar.adapters.sources.company_boards import (
    companies_on,
    eligibility_of,
    is_software,
    region_hint,
)
from jobradar.adapters.sources.greenhouse import GreenhouseSource
from jobradar.domain.region import WORLDWIDE, Eligibility

LATAM = frozenset({"latam", "central_america", "south_america"})


def greenhouse_job(number: int = 1, title: str = "Software Engineer", **fields):
    return {
        "id": number,
        "title": title,
        "absolute_url": "https://acme.example/careers?gh_jid=1",
        "location": {"name": "Remote - US"},
        "offices": [],
        "content": "&lt;p&gt;We build &lt;strong&gt;rockets&lt;/strong&gt;.&lt;/p&gt;",
        "first_published": "2026-12-01T10:00:00-05:00",
    } | fields


def ashby_job(title: str = "Software Engineer", **fields):
    return {
        "id": "a1",
        "title": title,
        "location": "Toronto",
        "secondaryLocations": [],
        "address": {"postalAddress": {"addressCountry": "Canada"}},
        "isListed": True,
        "workplaceType": "Remote",
        "publishedAt": "2026-12-01T10:00:00.000+00:00",
        "jobUrl": "https://jobs.ashbyhq.com/acme/a1",
        "descriptionHtml": "<p>We build models.</p>",
        "descriptionPlain": "We build models.",
        "compensation": {"compensationTierSummary": "$100K – $120K"},
    } | fields


class Boards:
    """Answers with the next response for each board, the last one from then on."""

    def __init__(self, **answers: list[httpx2.Response | Exception]) -> None:
        self._answers = answers

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        [board] = [name for name in self._answers if f"/{name}" in request.url.path]
        left = self._answers[board]
        answer = left.pop(0) if len(left) > 1 else left[0]
        if isinstance(answer, Exception):
            raise answer
        return answer


def listing(*jobs) -> httpx2.Response:
    return httpx2.Response(200, json={"jobs": list(jobs)})


def source(kind, **answers):
    names = {board: board.capitalize() for board in answers}
    return kind(names, httpx2.MockTransport(Boards(**answers)))


def only_job(kind, item):
    found = source(kind, acme=[listing(item)])
    [raw] = found.fetch()
    return found.to_job(raw)


def test_a_posting_of_greenhouse():
    job = only_job(GreenhouseSource, greenhouse_job())

    assert (job.company, job.title) == ("Acme", "Software Engineer")
    assert job.url == "https://boards.greenhouse.io/acme/jobs/1"
    assert job.description_md == "We build **rockets**."
    assert job.region_hint == "Remote - US"
    assert job.eligibility == Eligibility(countries=frozenset({"US"}))
    assert job.posted_at.isoformat() == "2026-12-01T10:00:00-05:00"


def test_a_posting_of_ashby():
    job = only_job(AshbySource, ashby_job())

    assert (job.company, job.title) == ("Acme", "Software Engineer")
    assert job.url == "https://jobs.ashbyhq.com/acme/a1"
    assert job.description_md == "We build models."
    assert job.eligibility == Eligibility(countries=frozenset({"CA"}))
    assert (job.remote_modality, job.salary_raw) == ("fully_remote", "$100K – $120K")


def test_one_of_ashby_that_is_not_listed_is_left_out():
    assert source(AshbySource, acme=[listing(ashby_job(isListed=False))]).fetch() == []


def test_a_region_wins_over_the_address_of_the_office():
    job = only_job(AshbySource, ashby_job(location="Remote, LATAM"))

    assert job.eligibility == Eligibility(regions=LATAM)


@pytest.mark.parametrize(
    ("location", "country"), [("Hybrid", "PT"), ("Remote", None), ("Berlin", "DE")]
)
def test_the_offices_tell_the_place_if_the_location_does_not(location, country):
    offices = [{"name": "Lisbon, Portugal"}]
    item = greenhouse_job(location={"name": location}, offices=offices)

    eligibility = only_job(GreenhouseSource, item).eligibility

    expected = Eligibility(countries=frozenset({country})) if country else None
    assert eligibility == expected


# They are stored as one: with the places of the first alone, the one in Colombia
# would be hidden from whoever lives there.
def test_a_title_in_several_places_hires_in_all_of_them():
    found = source(
        GreenhouseSource,
        acme=[
            listing(
                greenhouse_job(1, location={"name": "Austin, TX"}),
                greenhouse_job(2, location={"name": "Colombia"}),
            )
        ],
    )

    jobs = [found.to_job(raw) for raw in found.fetch()]

    both = Eligibility(countries=frozenset({"US", "CO"}))
    assert [job.eligibility for job in jobs] == [both, both]
    assert jobs[0].canonical_key == jobs[1].canonical_key


def test_a_page_that_is_gone_does_not_stop_the_others(caplog):
    found = source(
        GreenhouseSource, gone=[httpx2.Response(404)], acme=[listing(greenhouse_job())]
    )

    assert [raw.external_id for raw in found.fetch()] == ["acme/1"]
    assert "gone" in caplog.text


@pytest.mark.parametrize(
    "failure", [httpx2.Response(503), httpx2.ConnectError("reset")]
)
def test_a_page_is_asked_for_twice_before_the_sync_fails(failure):
    once = source(GreenhouseSource, acme=[failure, listing(greenhouse_job())])
    always = source(GreenhouseSource, acme=[failure])

    assert len(once.fetch()) == 1
    with pytest.raises(httpx2.HTTPError):
        always.fetch()


@pytest.mark.parametrize(
    ("title", "kept"),
    [
        ("Senior Software Engineer, Payments", True),
        ("QA Tester", True),
        ("Forward Deployed Engineer", True),
        ("Site Reliability Engineer", True),
        ("Propulsion Engineer", False),
        ("Account Executive", False),
    ],
)
def test_only_the_jobs_about_software_are_kept(title, kept):
    assert is_software(title) is kept


@pytest.mark.parametrize(
    ("place", "countries"),
    [
        ("San Francisco, CA | New York City, NY", {"US"}),
        ("Ontario, CAN; Remote-Friendly, United States", {"CA", "US"}),
        ("Toronto, ON", {"CA"}),
        ("Dublin, CA", {"US"}),
        ("Dublin", {"IE"}),
        ("São Paulo", {"BR"}),
        ("Atlanta, Georgia", {"US"}),
        ("Remote - Georgia; Remote - Texas", {"US"}),
        ("Tbilisi, Georgia", {"GE"}),
        ("SF, NYC, Remote", {"US"}),
    ],
)
def test_the_countries_of_a_place(place, countries):
    assert eligibility_of([place]) == Eligibility(countries=frozenset(countries))


@pytest.mark.parametrize("place", ["Remote", "Hybrid", "", "N/A"])
def test_a_place_that_says_nothing_is_unknown(place):
    assert eligibility_of([place]) is None


def test_the_places_that_are_regions():
    assert eligibility_of(["Remote, Global"]) == WORLDWIDE
    assert eligibility_of(["LATAM"]) == Eligibility(regions=LATAM)


def test_many_places_are_counted():
    assert region_hint([]) is None
    assert region_hint(["Lima", "Quito"]) == "Lima; Quito"
    assert region_hint(["Lima", "Quito", "Cali", "Cusco"]) == "Lima and 3 more places"


# What goes in the address of a request.
@pytest.mark.parametrize("site", ["greenhouse", "ashby"])
def test_every_company_has_a_board_and_a_name(site):
    companies = companies_on(site)

    assert all(re.fullmatch(r"[a-z0-9.-]+", board) for board in companies)
    assert all(name.strip() for name in companies.values())
    assert len(set(companies.values())) == len(companies)
