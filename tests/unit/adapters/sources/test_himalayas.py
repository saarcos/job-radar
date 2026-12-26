import json
import logging
import re
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime
from typing import Any

import httpx2
import pytest

from jobradar.adapters.sources.himalayas import HimalayasSource
from jobradar.domain.entities import RawJob
from jobradar.domain.region import WORLDWIDE, Eligibility, allows

# Each posting of the fixture, named by its company.
AZUMO = "Azumo"  # English, 45 countries of Latin America, no salary
INITIUM = "Initium Software"  # Spanish, Ecuador and the United States
MOTU_NOVU = "Motu Novu LLC"  # no countries, paid by the hour
SELECTION_BOOK = "Selection Book"  # two levels, one amount
ALL_COMPANIES = [AZUMO, INITIUM, MOTU_NOVU, SELECTION_BOOK]

HTML_TAG = re.compile(r"</?[a-zA-Z][^>]*>")


class FakeApi:
    """Answers each request with the next response, and keeps the requests."""

    def __init__(self, *responses: httpx2.Response) -> None:
        self._responses = list(responses)
        self.requests: list[dict[str, str]] = []

    def __call__(self, request: httpx2.Request) -> httpx2.Response:
        self.requests.append(dict(request.url.params))
        return self._responses.pop(0)


def page(*items: dict[str, Any]) -> httpx2.Response:
    return httpx2.Response(200, json={"totalCount": 5000, "jobs": list(items)})


def refused(status: int, **headers: str) -> httpx2.Response:
    return httpx2.Response(status, headers=headers, json={"ok": False})


def source_with(
    api: Callable[[httpx2.Request], httpx2.Response],
    country: str | None = "EC",
    searches: tuple[str, ...] = ("developer",),
) -> HimalayasSource:
    return HimalayasSource(country, searches, transport=httpx2.MockTransport(api))


@pytest.fixture
def items(load_fixture) -> dict[str, dict[str, Any]]:
    jobs = load_fixture("himalayas_sample.json")["jobs"]
    return {job["companyName"]: job for job in jobs}


@pytest.fixture
def raw(items) -> Callable[[str], RawJob]:
    def of(company: str) -> RawJob:
        [only] = source_with(FakeApi(page(items[company]), page())).fetch()
        return only

    return of


@pytest.fixture
def job(raw):
    return lambda company: HimalayasSource("EC").to_job(raw(company))


@pytest.fixture
def waits(monkeypatch) -> list[float]:
    slept: list[float] = []
    monkeypatch.setattr("time.sleep", slept.append)
    return slept


def job_with(original: RawJob, **changes: Any):
    changed = replace(original, payload={**original.payload, **changes})
    return HimalayasSource("EC").to_job(changed)


# Fetching


def test_reads_every_page_until_one_is_empty(items):
    # The second page is short, and it is not the last.
    api = FakeApi(
        page(items[AZUMO], items[INITIUM]),
        page(items[MOTU_NOVU]),
        page(items[SELECTION_BOOK]),
        page(),
    )

    raws = source_with(api).fetch()

    assert [raw.external_id for raw in raws] == [
        items[company]["guid"] for company in ALL_COMPANIES
    ]
    assert [request["page"] for request in api.requests] == ["1", "2", "3", "4"]


def test_asks_for_the_country_and_leaves_out_ai_training():
    api = FakeApi(page())

    source_with(api, country="EC").fetch()

    assert api.requests == [
        {
            "q": "developer",
            "country": "EC",
            "ai_training": "hide",
            "sort": "recent",
            "page": "1",
        }
    ]


def test_without_a_country_asks_for_those_open_to_the_world():
    api = FakeApi(page())

    source_with(api, country=None).fetch()

    [request] = api.requests
    assert request["worldwide"] == "true"
    assert "country" not in request


def test_a_posting_found_twice_comes_once(items):
    api = FakeApi(
        page(items[AZUMO]), page(), page(items[AZUMO], items[INITIUM]), page()
    )

    raws = source_with(api, searches=("developer", "qa engineer")).fetch()

    assert [raw.external_id for raw in raws] == [
        items[AZUMO]["guid"],
        items[INITIUM]["guid"],
    ]


def test_waits_what_it_is_told_and_asks_for_the_same_page(items, waits):
    api = FakeApi(refused(429, **{"Retry-After": "46"}), page(items[AZUMO]), page())

    raws = source_with(api).fetch()

    assert waits == [46]
    assert [request["page"] for request in api.requests] == ["1", "1", "2"]
    assert len(raws) == 1


def test_waits_a_minute_if_it_is_not_told_how_long(waits):
    source_with(FakeApi(refused(429), page())).fetch()

    assert waits == [60]


def test_does_not_wait_for_hours(waits):
    api = FakeApi(refused(429, **{"Retry-After": "36000"}))

    with pytest.raises(httpx2.HTTPStatusError):
        source_with(api).fetch()

    assert waits == []


# A failed fetch closes nothing; a partial one would close what it left out.
@pytest.mark.parametrize(
    "answers",
    [
        (refused(500),),
        (refused(429), refused(429)),
    ],
    ids=["an error", "refused again after the wait"],
)
def test_a_page_that_fails_fails_the_fetch(items, waits, answers):
    api = FakeApi(page(items[AZUMO]), *answers)

    with pytest.raises(httpx2.HTTPStatusError):
        source_with(api).fetch()


def test_warns_when_a_search_has_more_than_it_reads(items, caplog):
    endless = lambda request: page(items[AZUMO])  # noqa: E731

    with caplog.at_level(logging.WARNING):
        source_with(endless).fetch()

    assert "'developer' has more than 40 pages" in caplog.text


@pytest.mark.parametrize("company", ALL_COMPANIES)
def test_the_link_is_the_one_they_give(company, items, raw):
    url = raw(company).url

    assert url == items[company]["applicationLink"]
    assert url.startswith(HimalayasSource.site)


def test_payload_leaves_out_the_logo_and_the_repeated_text(items, raw):
    payload = raw(AZUMO).payload

    assert set(items[AZUMO]) - set(payload) == {"excerpt", "companyLogo"}
    assert json.loads(json.dumps(payload)) == payload


# Mapping


def test_identity_fields(job):
    posting = job(AZUMO)

    assert posting.company == "Azumo"
    assert posting.title == "QA Automation Engineer - Latin America - Remote"
    assert posting.source_slug == "himalayas"


def test_spaces_around_the_names_are_dropped(raw):
    posting = job_with(raw(AZUMO), companyName=" Azumo ", title="QA Engineer ")

    assert (posting.company, posting.title) == ("Azumo", "QA Engineer")


@pytest.mark.parametrize("company", ALL_COMPANIES)
def test_description_is_markdown(company, job):
    description = job(company).description_md

    assert len(description) > 500
    assert not HTML_TAG.search(description)


@pytest.mark.parametrize(
    ("company", "expected"),
    [(AZUMO, "en"), (INITIUM, "es"), (MOTU_NOVU, "en"), (SELECTION_BOOK, "es")],
)
def test_language_is_detected(company, expected, job):
    assert job(company).language == expected


def test_posted_at_is_in_utc(job):
    assert job(AZUMO).posted_at == datetime(2026, 12, 19, 12, 50, 40, tzinfo=UTC)


# So that a posting they take down closes in the next sync, and not weeks later.
def test_the_latest_date_it_can_run_is_not_an_expiry(items, job):
    assert items[AZUMO]["expiryDate"]

    assert job(AZUMO).expires_at is None


@pytest.mark.parametrize(
    ("company", "expected"),
    [
        (AZUMO, None),
        (MOTU_NOVU, "35-50 USD hourly"),
        (SELECTION_BOOK, "1200 USD monthly"),
    ],
)
def test_salary(company, expected, job):
    assert job(company).salary_raw == expected


@pytest.mark.parametrize(
    ("levels", "expected"),
    [
        (["Entry-level"], "junior"),
        (["Mid-level"], "semi_senior"),
        (["Senior"], "senior"),
        (["Manager"], "expert"),
        (["Director"], "expert"),
        (["Executive"], "expert"),
        ([], None),
        # No single level: None shows it to every profile.
        (["Entry-level", "Mid-level"], None),
    ],
)
def test_seniority(raw, caplog, levels, expected):
    with caplog.at_level(logging.WARNING):
        posting = job_with(raw(AZUMO), seniority=levels)

    assert posting.seniority_hint == expected
    assert not caplog.records


def test_an_unknown_seniority_is_kept_with_a_warning(raw, caplog):
    with caplog.at_level(logging.WARNING):
        posting = job_with(raw(AZUMO), seniority=["Wizard"])

    assert posting.seniority_hint == "Wizard"
    assert "unknown seniority 'Wizard'" in caplog.text


@pytest.mark.parametrize(
    ("company", "expected"),
    [
        (AZUMO, "45 countries"),
        (INITIUM, "Ecuador, United States"),
        (MOTU_NOVU, "Worldwide"),
    ],
)
def test_region_hint_fits_in_a_line(company, expected, job):
    assert job(company).region_hint == expected


def test_eligibility_is_the_countries_it_lists(job):
    assert job(INITIUM).eligibility == Eligibility(countries=frozenset({"EC", "US"}))


def test_no_countries_is_the_whole_world(job):
    assert job(MOTU_NOVU).eligibility == WORLDWIDE


def test_every_country_of_a_long_list_is_known(items, job, caplog):
    with caplog.at_level(logging.WARNING):
        eligibility = job(AZUMO).eligibility

    assert len(eligibility.countries) == len(items[AZUMO]["locationRestrictions"])
    assert not caplog.records


@pytest.mark.parametrize(
    ("name", "code"),
    [
        ("Russian Federation", "RU"),
        ("Congo", "CG"),
        ("Congo, The Democratic Republic of the", "CD"),
        ("Virgin Islands, U.S.", "VI"),
        ("Côte d'Ivoire", "CI"),
        ("Georgia", "GE"),
        ("Kosovo", "XK"),
    ],
)
def test_country_names_as_they_write_them(raw, name, code):
    posting = job_with(raw(AZUMO), locationRestrictions=[name])

    assert posting.eligibility == Eligibility(countries=frozenset({code}))


def test_an_unknown_country_leaves_eligibility_unknown_with_a_warning(raw, caplog):
    with caplog.at_level(logging.WARNING):
        posting = job_with(raw(AZUMO), locationRestrictions=["Chile", "Atlantis"])

    assert posting.eligibility is None
    assert "Atlantis" in caplog.text


@pytest.mark.parametrize(
    ("company", "country", "expected"),
    [
        (AZUMO, "EC", True),
        (AZUMO, "DE", False),
        (INITIUM, "PE", False),
        (MOTU_NOVU, "DE", True),
    ],
)
def test_who_may_apply(company, country, expected, job):
    assert allows(job(company).eligibility, country, frozenset()) is expected


@pytest.mark.parametrize("field", ["title", "companyName", "pubDate"])
def test_a_missing_field_fails_instead_of_inventing_one(raw, field):
    original = raw(AZUMO)
    payload = {name: value for name, value in original.payload.items() if name != field}

    with pytest.raises(KeyError):
        HimalayasSource("EC").to_job(replace(original, payload=payload))
