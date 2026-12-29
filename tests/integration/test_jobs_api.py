"""GET /api/jobs, and GET and PATCH /api/jobs/{id}, against a real Postgres.

Dates are relative to the real clock: the list compares them with now().
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    JobPostingRow,
    JobPostingSourceRow,
    SearchProfileRow,
    SourceRow,
)
from jobradar.adapters.persistence.repositories.llm_calls import add_calls
from jobradar.ports.llm import LLMUsage

NOW = datetime.now(UTC)


def days_ago(days: float) -> datetime:
    return NOW - timedelta(days=days)


def add_posting(
    session: Session, title: str, *, sources: tuple[str, ...] = ("getonboard",), **kw
) -> int:
    """Store a posting with one sighting per slug in sources, and commit."""
    fields = {
        "canonical_key": title,
        "company": "Acme",
        "title": title,
        "url": f"https://jobs.example/{title.replace(' ', '-')}",
        "description_md": "We build our API with Python.",
        "language": "en",
        "posted_at": days_ago(5),
    }
    posting = JobPostingRow(**(fields | kw))
    session.add(posting)
    session.flush()
    source_ids = dict(session.execute(select(SourceRow.slug, SourceRow.id)).all())
    for number, slug in enumerate(sources):
        session.add(
            JobPostingSourceRow(
                job_posting_id=posting.id,
                source_id=source_ids[slug],
                external_id=f"{posting.id}-{number}",
                url=f"https://{slug}.example/{posting.id}-{number}",
                payload_json={"secret": "payload"},
                content_hash="hash",
            )
        )
    session.commit()
    return posting.id


def add_profile(session: Session, **fields) -> int:
    neutral = {
        "name": "Mine",
        "include_keywords": [],
        "exclude_keywords": [],
        "exclude_seniority": [],
    }
    row = SearchProfileRow(**(neutral | fields))
    session.add(row)
    session.commit()
    return row.id


def titles(client: TestClient, **params) -> list[str]:
    response = client.get("/api/jobs", params=params)
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()["items"]]


# Which profile


def test_without_a_profile_id_the_default_profile_filters(client, session):
    # The seeded default keeps postings up to 60 days old.
    add_posting(session, "Recent", posted_at=days_ago(59))
    add_posting(session, "Old", posted_at=days_ago(61))

    assert titles(client) == ["Recent"]


def test_the_profile_given_filters_instead_of_the_default(client, session):
    add_posting(session, "Recent", posted_at=days_ago(59))
    add_posting(session, "Old", posted_at=days_ago(61))
    patient = add_profile(session, max_age_days=90)

    assert titles(client, profile_id=patient) == ["Recent", "Old"]


def test_an_unknown_profile_is_a_404(client):
    response = client.get("/api/jobs", params={"profile_id": 999})

    assert response.status_code == 404
    assert response.json() == {"detail": "search profile 999 not found"}


@pytest.mark.parametrize(
    ("filters", "left_out"),
    [
        ({"include_keywords": ["go"]}, {}),
        ({"exclude_keywords": ["marketing"]}, {"title": "Marketing Engineer"}),
        ({"exclude_seniority": ["staff"]}, {"title": "Staff Engineer"}),
        ({"seniority_levels": ["junior"]}, {"seniority_hint": "senior"}),
        ({"languages": ["es"]}, {}),
        ({"country": "EC"}, {"eligible_regions": [], "eligible_countries": ["US"]}),
        ({"beginner_keywords": ["devops"]}, {"title": "DevOps Engineer"}),
        (
            {"regions": ["latam"]},
            {"eligible_regions": ["europe"], "eligible_countries": []},
        ),
    ],
    ids=lambda value: next(iter(value), None) if isinstance(value, dict) else None,
)
def test_every_filter_of_the_profile_reaches_the_list(
    client, session, filters, left_out
):
    add_posting(session, **({"title": "Engineer"} | left_out))
    profile = add_profile(session, **filters)

    assert len(titles(client)) == 1
    assert titles(client, profile_id=profile) == []


# Which postings


def test_closed_postings_are_not_listed(client, session):
    add_posting(session, "Open")
    add_posting(session, "Closed", is_open=False, closed_at=days_ago(1))

    assert titles(client) == ["Open"]


def test_the_sql_cut_keeps_what_the_prefilter_keeps(client, session):
    # We Work Remotely keeps the original date of a renewed posting.
    add_posting(session, "Renewed", posted_at=days_ago(88), expires_at=days_ago(-20))
    add_posting(session, "No dates", posted_at=None)
    add_posting(session, "Expired", posted_at=days_ago(1), expires_at=days_ago(1))

    assert titles(client) == ["Renewed", "No dates"]


def test_a_profile_with_sources_lists_only_their_postings(client, session):
    add_posting(session, "Board", sources=("getonboard",))
    add_posting(session, "Remote", sources=("weworkremotely",))
    add_posting(session, "Both", sources=("getonboard", "weworkremotely"))
    one = add_profile(session, source_slugs=["getonboard"])
    off = add_profile(session, source_slugs=[])

    assert set(titles(client, profile_id=one)) == {"Board", "Both"}
    assert set(titles(client, profile_id=off)) == {"Board", "Remote", "Both"}


def test_a_posting_with_an_application_is_not_listed(client, session):
    applied = add_posting(session, "Applied")
    session.add(ApplicationRow(job_posting_id=applied, status="applied"))
    session.commit()

    assert titles(client) == []


# Status


@pytest.fixture
def one_per_status(session):
    for status in ("new", "seen", "dismissed"):
        add_posting(session, status, status=status)


def test_without_a_status_dismissed_postings_are_hidden(client, one_per_status):
    assert set(titles(client)) == {"new", "seen"}


@pytest.mark.parametrize("status", ["new", "seen", "dismissed"])
def test_a_status_lists_only_its_postings(client, one_per_status, status):
    assert titles(client, status=status) == [status]


def test_dismissed_postings_still_have_to_pass_the_other_rules(client, session):
    add_posting(session, "Staff Engineer", status="dismissed")
    profile = add_profile(session, exclude_seniority=["staff"])

    assert titles(client, status="dismissed", profile_id=profile) == []


@pytest.fixture
def only_in_the_us(session) -> dict[str, list[str]]:
    return {"eligible_regions": [], "eligible_countries": ["US"]}


def test_elsewhere_lists_what_may_take_whoever_is_abroad(
    client, session, only_in_the_us
):
    only_in_the_us["description_md"] = "We build with Python. We sponsor visas."
    add_posting(session, "Here", eligible_regions=[], eligible_countries=["EC"])
    add_posting(session, "Unknown")
    add_posting(session, "There", **only_in_the_us)
    add_posting(session, "There, seen", status="seen", **only_in_the_us)
    add_posting(session, "There, dismissed", status="dismissed", **only_in_the_us)
    add_posting(session, "Staff, there", **only_in_the_us)
    add_posting(session, "Senior, there", **only_in_the_us)
    add_posting(session, "No help", **only_in_the_us | {"description_md": "Python."})
    ecuador = add_profile(
        session,
        country="EC",
        exclude_seniority=["staff"],
        seniority_levels=["junior", "semi_senior"],
    )

    assert set(titles(client, profile_id=ecuador)) == {"Here", "Unknown"}
    elsewhere = titles(client, profile_id=ecuador, apart="elsewhere")
    assert set(elsewhere) == {"There", "There, seen"}


def test_one_dismissed_out_of_those_elsewhere_can_be_found_again(
    client, session, only_in_the_us
):
    add_posting(session, "There", status="dismissed", **only_in_the_us)
    ecuador = add_profile(session, country="EC")

    assert titles(client, status="dismissed", profile_id=ecuador) == ["There"]


def test_nothing_is_elsewhere_if_the_profile_does_not_say_where_the_user_is(
    client, session, only_in_the_us
):
    text = {"description_md": "We sponsor visas."}
    add_posting(session, "There", **only_in_the_us, **text)

    assert titles(client, apart="elsewhere") == []


@pytest.fixture
def python_on_file(client) -> None:
    client.put("/api/skills", json=[{"category": "Backend", "name": "Python"}])


def test_weak_matches_are_listed_apart(client, session, python_on_file):
    ruby = {"description_md": "Ruby and Vue. At least 3 years of experience."}
    add_posting(session, "Python Developer")
    add_posting(session, "Ruby Developer", **ruby)
    add_posting(session, "Ruby Developer, seen", status="seen", **ruby)
    add_posting(session, "Ruby Developer, dismissed", status="dismissed", **ruby)
    add_posting(session, "Junior Ruby Developer", description_md="Ruby and Vue.")
    add_posting(session, "DevOps Engineer")
    add_posting(session, "Staff DevOps Engineer")
    picky = {
        "beginner_keywords": ["devops"],
        "min_tech_match": 40,
        "exclude_seniority": ["staff"],
    }
    profile = add_profile(session, **picky)

    shown = {"Python Developer", "Junior Ruby Developer"}
    weak = {"Ruby Developer", "Ruby Developer, seen", "DevOps Engineer"}
    assert set(titles(client, profile_id=profile)) == shown
    assert set(titles(client, profile_id=profile, apart="weak")) == weak
    assert set(titles(client, profile_id=profile, status="new")) == shown
    # Wherever it was dismissed from, it has to be found again.
    assert titles(client, profile_id=profile, status="dismissed") == [
        "Ruby Developer, dismissed"
    ]
    counted = client.post("/api/search-profiles/preview", json=picky).json()
    assert counted == {"matching": 2, "total": 6}


def test_nothing_is_weak_for_a_profile_that_does_not_ask_for_it(
    client, session, python_on_file
):
    add_posting(session, "DevOps Engineer", description_md="Ruby. 9+ years.")

    assert titles(client) == ["DevOps Engineer"]
    assert titles(client, apart="weak") == []


@pytest.mark.parametrize("apart", ["elsewhere", "weak"])
@pytest.mark.parametrize("other", [{"handpicked": True}, {"status": "new"}])
def test_what_is_apart_is_a_list_of_its_own(client, apart, other):
    response = client.get("/api/jobs", params={"apart": apart} | other)

    assert response.status_code == 422


def test_an_unknown_status_is_a_422(client):
    assert client.get("/api/jobs", params={"status": "applied"}).status_code == 422


# Order and pages


def test_newest_first_then_by_id_and_undated_last(client, session):
    same_day = days_ago(3)
    add_posting(session, "No date", posted_at=None)
    add_posting(session, "Tied, stored first", posted_at=same_day)
    add_posting(session, "Tied, stored last", posted_at=same_day)
    add_posting(session, "Newest", posted_at=days_ago(1))

    assert titles(client) == [
        "Newest",
        "Tied, stored last",
        "Tied, stored first",
        "No date",
    ]


def test_pages_split_the_list_without_repeating(client, session):
    for day in range(1, 6):
        add_posting(session, f"{day} days ago", posted_at=days_ago(day))

    pages = [
        client.get("/api/jobs", params={"page": page, "size": 2}).json()
        for page in (1, 2, 3, 4)
    ]

    assert [[item["title"] for item in page["items"]] for page in pages] == [
        ["1 days ago", "2 days ago"],
        ["3 days ago", "4 days ago"],
        ["5 days ago"],
        [],
    ]
    assert [(p["total"], p["page"], p["size"]) for p in pages] == [
        (5, 1, 2),
        (5, 2, 2),
        (5, 3, 2),
        (5, 4, 2),
    ]


def test_the_screen_can_ask_for_the_whole_list_at_once(client):
    assert client.get("/api/jobs", params={"size": 2000}).status_code == 200


@pytest.mark.parametrize("params", [{"size": 2001}, {"size": 0}, {"page": 0}])
def test_a_page_out_of_range_is_a_422(client, params):
    assert client.get("/api/jobs", params=params).status_code == 422


# What each item carries


def test_an_item_carries_the_listing_fields_without_the_description(client, session):
    posted_at = days_ago(5)
    posting = add_posting(
        session,
        "Backend Engineer",
        posted_at=posted_at,
        region_hint="Anywhere in the World",
        salary_raw="3000 - 4000",
        remote_modality="fully_remote",
        seniority_hint="senior",
        applications_count=7,
    )
    stored = session.get(JobPostingRow, posting)

    [item] = client.get("/api/jobs").json()["items"]

    dates = {
        field: datetime.fromisoformat(item.pop(field))
        for field in ("posted_at", "first_seen_at", "last_seen_at")
    }
    assert dates == {
        "posted_at": posted_at,
        "first_seen_at": stored.first_seen_at,
        "last_seen_at": stored.last_seen_at,
    }
    assert item == {
        "id": posting,
        "company": "Acme",
        "title": "Backend Engineer",
        "url": "https://jobs.example/Backend-Engineer",
        "region_hint": "Anywhere in the World",
        "salary_raw": "3000 - 4000",
        "remote_modality": "fully_remote",
        "seniority_hint": "senior",
        "applications_count": 7,
        "language": "en",
        "expires_at": None,
        "status": "new",
        "sources": ["getonboard"],
        "place": None,
        "years": None,
    }


def test_sources_come_once_each_in_priority_order(client, session):
    add_posting(
        session, "Twice", sources=("weworkremotely", "getonboard", "weworkremotely")
    )

    [item] = client.get("/api/jobs").json()["items"]

    assert item["sources"] == ["getonboard", "weworkremotely"]


# Detail


def test_the_detail_adds_the_description_and_every_sighting(client, session):
    posting = add_posting(
        session, "Backend Engineer", sources=("weworkremotely", "getonboard")
    )

    detail = client.get(f"/api/jobs/{posting}").json()

    assert detail["title"] == "Backend Engineer"
    assert detail["description_md"] == "We build our API with Python."
    assert (detail["is_open"], detail["closed_at"]) == (True, None)
    assert detail["sources"] == ["getonboard", "weworkremotely"]
    assert [(s["source"], s["url"]) for s in detail["sightings"]] == [
        ("getonboard", f"https://getonboard.example/{posting}-1"),
        ("weworkremotely", f"https://weworkremotely.example/{posting}-0"),
    ]
    assert set(detail["sightings"][0]) == {
        "source",
        "url",
        "expires_at",
        "last_seen_at",
    }


def test_a_closed_posting_still_has_a_detail(client, session):
    closed = add_posting(session, "Closed", is_open=False, closed_at=days_ago(1))

    response = client.get(f"/api/jobs/{closed}")

    assert response.status_code == 200
    assert response.json()["is_open"] is False


def test_opening_the_detail_does_not_mark_it_as_seen(client, session):
    posting = add_posting(session, "Backend Engineer")

    assert client.get(f"/api/jobs/{posting}").json()["status"] == "new"
    assert client.get(f"/api/jobs/{posting}").json()["status"] == "new"


def test_the_detail_says_which_technologies_asked_for_are_on_file(client, session):
    posting = add_posting(
        session, "Go Engineer", description_md="Kubernetes, Python and Docker."
    )
    skills = [{"category": "Tools", "name": "Docker"}]
    assert client.put("/api/skills", json=skills).status_code == 200

    detail = client.get(f"/api/jobs/{posting}").json()

    # The title asks too.
    assert detail["match"] == {
        "on_file": ["Docker"],
        "not_on_file": ["Go", "Kubernetes", "Python"],
    }


def test_there_is_no_match_without_facts_nor_without_technologies(client, session):
    posting = add_posting(session, "Backend Engineer")
    silent = add_posting(session, "Accountant", description_md=None)

    assert client.get(f"/api/jobs/{posting}").json()["match"] is None

    skills = [{"category": "Tools", "name": "Docker"}]
    assert client.put("/api/skills", json=skills).status_code == 200
    assert client.get(f"/api/jobs/{silent}").json()["match"] is None


def usage(cost: str | None) -> LLMUsage:
    if cost is None:
        return LLMUsage("model-x", 1000, 200, None, None)
    return LLMUsage("model-a", 1000, 200, Decimal(cost), "0.4.0")


def test_the_detail_adds_up_what_the_posting_has_cost(client, session):
    posting = add_posting(session, "Backend Engineer")
    other = add_posting(session, "Frontend Engineer")
    add_calls(session, "resume", posting, [usage("0.07")])
    # Paid for, like the one that worked.
    add_calls(session, "resume", posting, [usage("0.03")], error="cut short")
    add_calls(session, "resume", None, [usage("5")])
    session.commit()

    assert client.get(f"/api/jobs/{posting}").json()["spent_usd"] == "0.100000"
    assert client.get(f"/api/jobs/{other}").json()["spent_usd"] == "0"


def test_what_a_posting_has_cost_is_unknown_if_a_price_is(client, session):
    posting = add_posting(session, "Backend Engineer")
    add_calls(session, "resume", posting, [usage("0.07")])
    add_calls(session, "resume", posting, [usage(None)])
    session.commit()

    assert client.get(f"/api/jobs/{posting}").json()["spent_usd"] is None


def test_an_unknown_posting_is_a_404(client):
    response = client.get("/api/jobs/999")

    assert response.status_code == 404
    assert response.json() == {"detail": "posting 999 not found"}


# Whether it takes the user's country

IN_INDIA = "This role will be remote, and based in India."


def add_worldwide(session: Session, title: str, line: str, *text: str, **kw) -> int:
    """Store a posting that is worldwide for its feed, and says more in its text."""
    return add_posting(
        session,
        title,
        sources=("weworkremotely",),
        eligible_regions=["worldwide"],
        eligible_countries=[],
        description_md="\n\n".join([f"**Headquarters:** {line}", *text]),
        **kw,
    )


@pytest.fixture
def one_per_mark(session) -> int:
    """A posting with each mark, and one without; the id of a profile of Ecuador."""
    add_worldwide(session, "Open", "Remote - LATAM", posted_at=days_ago(1))
    add_worldwide(session, "Check", "United States | Remote", posted_at=days_ago(2))
    add_worldwide(session, "No", "Remote - India", IN_INDIA, posted_at=days_ago(3))
    add_posting(session, "Unmarked", posted_at=days_ago(4))
    return add_profile(session, country="EC", regions=["latam"])


def test_the_list_says_whether_each_posting_takes_the_users_country(
    client, one_per_mark
):
    items = client.get("/api/jobs", params={"profile_id": one_per_mark}).json()["items"]

    assert {item["title"]: item["place"] for item in items} == {
        "Open": {"verdict": "open", "places": ["LATAM"]},
        "Check": {"verdict": "check", "places": ["United States"]},
        "No": {"verdict": "no", "places": ["India"]},
        "Unmarked": None,
    }


def test_a_profile_without_a_country_has_no_marks(client, one_per_mark):
    items = client.get("/api/jobs").json()["items"]

    assert [item["place"] for item in items] == [None] * 4


def test_the_likeliest_to_take_the_user_go_first(client, session, one_per_mark):
    add_worldwide(session, "New no", "Remote - India", IN_INDIA, posted_at=days_ago(0))
    add_worldwide(session, "New check", "United States | Remote", posted_at=days_ago(0))
    add_posting(session, "New unmarked", posted_at=days_ago(0))

    # An open one goes before a newer one without a mark. In each group, the most
    # recent goes first.
    assert titles(client, profile_id=one_per_mark) == [
        "Open",
        "New unmarked",
        "Unmarked",
        "New check",
        "Check",
        "New no",
        "No",
    ]


def test_the_most_recent_go_first_if_no_profile_says_where_the_user_is(
    client, one_per_mark
):
    assert titles(client) == ["Open", "Check", "No", "Unmarked"]


def test_the_detail_quotes_what_the_mark_is_based_on(client, session):
    posting = add_worldwide(session, "No", "Remote - India", IN_INDIA)
    ecuador = add_profile(session, country="EC")
    india = add_profile(session, name="India", country="IN")

    def place(**params):
        return client.get(f"/api/jobs/{posting}", params=params).json()["place"]

    assert place(profile_id=ecuador) == {
        "verdict": "no",
        "places": ["India"],
        "quote": IN_INDIA,
    }
    assert place(profile_id=india)["verdict"] == "open"
    # The default profile, which has no country.
    assert place() is None


def test_marking_a_posting_answers_with_the_mark_of_the_profile(client, session):
    posting = add_worldwide(session, "No", "Remote - India", IN_INDIA)
    ecuador = add_profile(session, country="EC")

    response = client.patch(
        f"/api/jobs/{posting}", params={"profile_id": ecuador}, json={"status": "seen"}
    )

    assert response.json()["place"]["verdict"] == "no"


def test_a_posting_is_not_marked_for_an_unknown_profile(client, session):
    posting = add_posting(session, "Backend Engineer")
    params = {"profile_id": 999}

    read = client.get(f"/api/jobs/{posting}", params=params)
    marked = client.patch(
        f"/api/jobs/{posting}", params=params, json={"status": "dismissed"}
    )

    assert (read.status_code, marked.status_code) == (404, 404)
    assert read.json() == {"detail": "search profile 999 not found"}
    assert client.get(f"/api/jobs/{posting}").json()["status"] == "new"


# The years it asks for

SENIOR = "- 5+ years of experience with Python\n- 2 years leading a team, at least"


def test_the_list_has_the_most_years_and_the_detail_quotes_them(client, session):
    posting = add_posting(session, "Senior", description_md=SENIOR)
    add_posting(session, "Unsaid", posted_at=days_ago(6))

    items = client.get("/api/jobs").json()["items"]
    detail = client.get(f"/api/jobs/{posting}").json()

    assert [(item["title"], item["years"]) for item in items] == [
        ("Senior", 5),
        ("Unsaid", None),
    ]
    assert detail["years"] == {
        "most": 5,
        "quotes": ["5+ years of experience with Python"],
    }


# Marking


@pytest.mark.parametrize("status", ["seen", "dismissed"])
def test_marking_a_posting_stores_its_status(client, session, status):
    posting = add_posting(session, "Backend Engineer")

    response = client.patch(f"/api/jobs/{posting}", json={"status": status})

    assert response.status_code == 200
    assert response.json()["status"] == status
    # Another request, with another session: the change was committed.
    assert client.get(f"/api/jobs/{posting}").json()["status"] == status


def test_dismissing_a_posting_can_be_undone(client, session):
    posting = add_posting(session, "Backend Engineer")

    client.patch(f"/api/jobs/{posting}", json={"status": "dismissed"})
    hidden = titles(client)
    client.patch(f"/api/jobs/{posting}", json={"status": "seen"})

    assert hidden == []
    assert titles(client) == ["Backend Engineer"]


@pytest.mark.parametrize(
    "body",
    [{"status": "new"}, {"status": "applied"}, {}, {"status": "seen", "title": "x"}],
)
def test_only_a_known_status_can_be_set(client, session, body):
    posting = add_posting(session, "Backend Engineer")

    assert client.patch(f"/api/jobs/{posting}", json=body).status_code == 422
    assert client.get(f"/api/jobs/{posting}").json()["status"] == "new"


def test_marking_an_unknown_posting_is_a_404(client):
    response = client.patch("/api/jobs/999", json={"status": "seen"})

    assert response.status_code == 404
    assert response.json() == {"detail": "posting 999 not found"}
