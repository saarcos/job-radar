"""The CRUD of /api/search-profiles, against a real Postgres."""

from datetime import UTC, datetime

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import update
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    JobPostingRow,
    SearchProfileRow,
)
from tests.integration.database import meet
from tests.integration.test_jobs_api import add_posting, days_ago

# What a profile is when only its name is given, and what the migrations seed.
NEUTRAL = {
    "include_keywords": [],
    "exclude_keywords": [],
    "exclude_seniority": [],
    "seniority_levels": [],
    "languages": None,
    "max_age_days": 60,
    "source_slugs": None,
    "country": None,
    "regions": [],
    "beginner_keywords": [],
    "min_tech_match": None,
    "is_default": False,
}
FULL = {
    "name": "Backend",
    "include_keywords": ["python", "head of"],
    "exclude_keywords": ["marketing"],
    "exclude_seniority": ["staff"],
    "seniority_levels": ["semi_senior"],
    "languages": ["es", "en"],
    "max_age_days": 30,
    "source_slugs": ["getonboard"],
    "country": "EC",
    "regions": ["latam", "south_america"],
    "beginner_keywords": ["devops"],
    "min_tech_match": 40,
    "is_default": False,
}
SEEDED = {**NEUTRAL, "id": 1, "name": "All postings", "is_default": True}


def profiles(client: TestClient) -> list[dict]:
    response = client.get("/api/search-profiles")
    assert response.status_code == 200, response.text
    return response.json()


def create(client: TestClient, **fields) -> int:
    response = client.post("/api/search-profiles", json={"name": "Mine"} | fields)
    assert response.status_code == 201, response.text
    return response.json()["id"]


def default_names(client: TestClient) -> list[str]:
    return [profile["name"] for profile in profiles(client) if profile["is_default"]]


def test_a_new_database_lists_the_seeded_profile(client):
    assert profiles(client) == [SEEDED]


# Creating and replacing


def test_a_profile_with_only_a_name_is_neutral(client):
    response = client.post("/api/search-profiles", json={"name": "Mine"})

    assert response.status_code == 201
    assert response.json() == {**NEUTRAL, "id": 2, "name": "Mine"}
    assert profiles(client) == [SEEDED, response.json()]


def test_every_field_is_stored(client):
    created = client.post("/api/search-profiles", json=FULL).json()

    assert created == {**FULL, "id": 2}
    assert profiles(client)[1] == created


def test_replacing_a_profile_resets_the_fields_left_out(client):
    profile = create(client, **FULL)

    response = client.put(
        f"/api/search-profiles/{profile}", json={"name": "Mine", "country": "EC"}
    )

    expected = {**NEUTRAL, "id": profile, "name": "Mine", "country": "EC"}
    assert response.status_code == 200
    assert response.json() == expected
    assert profiles(client)[1] == expected


def test_every_level_a_source_publishes_can_be_chosen(client):
    levels = ["no_experience", "junior", "semi_senior", "senior", "expert"]

    create(client, seniority_levels=levels)

    assert profiles(client)[-1]["seniority_levels"] == levels


def test_words_are_stored_without_the_spaces_around_them(client):
    profile = create(client, include_keywords=[" python "])

    assert profiles(client)[1]["id"] == profile
    assert profiles(client)[1]["include_keywords"] == ["python"]


def test_editing_a_profile_changes_the_next_list(client, session: Session):
    session.add(
        JobPostingRow(
            canonical_key="acme|engineer",
            company="Acme",
            title="Engineer",
            url="https://jobs.example/1",
            posted_at=datetime.now(UTC),
        )
    )
    session.commit()
    profile = create(client)
    url = f"/api/jobs?profile_id={profile}"
    before = client.get(url).json()["total"]

    client.put(
        f"/api/search-profiles/{profile}",
        json={"name": "Mine", "exclude_keywords": ["engineer"]},
    )

    assert (before, client.get(url).json()["total"]) == (1, 0)


# Always one default


def test_creating_a_default_profile_replaces_the_old_default(client):
    create(client, name="Mine", is_default=True)

    assert default_names(client) == ["Mine"]


# Both directions: the order of the two writes matters, and the ORM would pick
# it by id.
@pytest.mark.parametrize("change", ["create", "replace"])
def test_two_new_defaults_at_once_leave_one(client, session, change):
    later = create(client, name="Later")
    session.execute(update(SearchProfileRow).values(is_default=False))
    lists = {"include_keywords": [], "exclude_keywords": [], "exclude_seniority": []}
    session.add(SearchProfileRow(name="First", is_default=True, **lists))
    session.flush()
    body = {"name": "Second", "is_default": True}

    response = meet(
        session,
        lambda: (
            client.post("/api/search-profiles", json=body)
            if change == "create"
            else client.put(f"/api/search-profiles/{later}", json=body)
        ),
    )

    assert response.status_code == 409
    assert response.json() == {
        "detail": "another default search profile was just saved; try again"
    }
    assert default_names(client) == ["First"]


def test_the_default_can_move_to_a_later_profile_and_back(client):
    later = create(client, name="Mine")

    client.put(
        f"/api/search-profiles/{later}", json={"name": "Mine", "is_default": True}
    )
    moved = default_names(client)
    client.put(
        "/api/search-profiles/1", json={"name": "All postings", "is_default": True}
    )

    assert moved == ["Mine"]
    assert default_names(client) == ["All postings"]


def test_the_default_profile_can_be_edited(client):
    response = client.put(
        "/api/search-profiles/1",
        json={"name": "All postings", "max_age_days": 90, "is_default": True},
    )

    assert response.status_code == 200
    assert profiles(client) == [{**SEEDED, "max_age_days": 90}]


@pytest.mark.parametrize("body", [{"name": "x", "is_default": False}, {"name": "x"}])
def test_the_default_profile_cannot_be_unset(client, body):
    response = client.put("/api/search-profiles/1", json=body)

    assert response.status_code == 409
    assert response.json() == {
        "detail": "the default search profile cannot be unset;"
        " make another one the default first"
    }
    assert profiles(client) == [SEEDED]


def test_the_default_profile_cannot_be_deleted(client):
    response = client.delete("/api/search-profiles/1")

    assert response.status_code == 409
    assert response.json() == {
        "detail": "the default search profile cannot be deleted;"
        " make another one the default first"
    }
    assert profiles(client) == [SEEDED]


# Deleting, and profiles that do not exist


def test_a_deleted_profile_is_gone(client):
    profile = create(client)

    response = client.delete(f"/api/search-profiles/{profile}")

    assert (response.status_code, response.content) == (204, b"")
    assert profiles(client) == [SEEDED]


def test_an_unknown_profile_is_a_404(client):
    replaced = client.put("/api/search-profiles/999", json={"name": "Mine"})
    deleted = client.delete("/api/search-profiles/999")

    for response in (replaced, deleted):
        assert response.status_code == 404
        assert response.json() == {"detail": "search profile 999 not found"}


# What would change the list in silence


@pytest.mark.parametrize(
    "wrong",
    [
        {"exclude_keyword": ["sales"]},
        {"name": " "},
        {"include_keywords": [""]},
        {"exclude_keywords": [" "]},
        {"exclude_seniority": [""]},
        {"seniority_levels": [""]},
        {"seniority_levels": ["semi-senior"]},
        {"languages": ["pt"]},
        {"max_age_days": 0},
        {"max_age_days": 3651},
        {"country": "ec"},
        {"country": "ECU"},
        {"regions": ["latm"]},
        {"regions": ["worldwide"]},
        {"source_slugs": ["getonbord"]},
        {"beginner_keywords": [" "]},
        {"min_tech_match": 0},
        {"min_tech_match": 101},
    ],
    ids=str,
)
def test_a_wrong_value_is_a_422_and_stores_nothing(client, wrong):
    profile = create(client)
    before = profiles(client)
    body = {"name": "Mine"} | wrong

    created = client.post("/api/search-profiles", json=body)
    replaced = client.put(f"/api/search-profiles/{profile}", json=body)

    assert (created.status_code, replaced.status_code) == (422, 422)
    assert profiles(client) == before


def test_the_error_names_the_sources_that_do_not_exist(client):
    response = client.post(
        "/api/search-profiles",
        json={"name": "Mine", "source_slugs": ["wwr", "getonboard", "getonbord"]},
    )

    assert response.json() == {"detail": "unknown source_slugs: getonbord, wwr"}


# The words a new search offers


def test_without_a_resume_only_the_roles_are_offered(client):
    response = client.get("/api/search-profiles/suggestions")

    assert response.status_code == 200
    suggestions = response.json()
    assert (suggestions["titles"], suggestions["technologies"]) == ([], [])
    assert [role["name"] for role in suggestions["roles"]][:3] == [
        "Backend",
        "Frontend",
        "Full-stack",
    ]
    assert not any(role["marked"] for role in suggestions["roles"])


def test_the_words_offered_come_from_the_stored_resume(client):
    client.put(
        "/api/profile",
        json={
            "full_name": "Ada Example",
            "headline": "Backend developer",
            "location": "Lima, Peru",
            "email": "ada@example.com",
            "phone": None,
            "links": [],
            "facts_language": "en",
            "summary": None,
        },
    )
    client.post(
        "/api/experiences",
        json={
            "role": "Support engineer",
            "company": "Globex",
            "location": None,
            "start_date": "2023-07",
            "end_date": None,
            "stack": ["PHP"],
            "bullets": ["Fixed 30 bugs"],
        },
    )
    client.put("/api/skills", json=[{"category": "Backend", "name": "Python"}])

    suggestions = client.get("/api/search-profiles/suggestions").json()

    assert suggestions["titles"] == ["Backend developer", "Support engineer"]
    assert [role["name"] for role in suggestions["roles"] if role["marked"]] == [
        "Backend"
    ]
    assert suggestions["roles"][0]["words"] == [
        "backend",
        "back-end",
        "back end",
        "server-side",
        "lado del servidor",
    ]
    assert suggestions["technologies"] == ["Python", "PHP"]


# Counting what a search would show, before it is saved


@pytest.fixture
def four_postings(session: Session) -> None:
    add_posting(session, "Python developer")
    add_posting(session, "React developer", description_md="We use React.")
    add_posting(session, "Old Python developer", posted_at=days_ago(90))
    add_posting(session, "Dismissed Python developer", status="dismissed")
    applied = add_posting(session, "Applied Python developer")
    session.add(ApplicationRow(job_posting_id=applied, status="applied"))
    session.commit()


def preview(client: TestClient, **filters) -> dict:
    response = client.post("/api/search-profiles/preview", json=filters)
    assert response.status_code == 200, response.text
    return response.json()


def test_the_preview_counts_what_the_search_would_show_out_of_all(
    client, four_postings
):
    # All: what the same days would show with no other filter. Never what
    # is dismissed or applied to, as in the list.
    assert preview(client, include_keywords=["react"]) == {"matching": 1, "total": 2}
    assert preview(client, include_keywords=["react"], max_age_days=120) == {
        "matching": 1,
        "total": 3,
    }


def test_the_preview_stores_nothing(client, four_postings):
    before = profiles(client)

    preview(client, include_keywords=["python"])

    assert profiles(client) == before


def test_the_preview_counts_only_the_sources_given(client, session: Session):
    add_posting(session, "Python developer", sources=("getonboard",))
    add_posting(session, "Python engineer", sources=("weworkremotely",))

    counted = preview(client, source_slugs=["weworkremotely"])

    assert counted == {"matching": 1, "total": 1}


def test_the_list_shows_as_many_as_the_preview_counted(client, four_postings):
    filters = {"include_keywords": ["python", "golang"], "exclude_keywords": ["old"]}
    profile = create(client, **filters)

    listed = client.get(f"/api/jobs?profile_id={profile}").json()["total"]

    assert preview(client, **filters)["matching"] == listed == 1


@pytest.mark.parametrize(
    "wrong",
    [{"max_age_days": 0}, {"regions": ["worldwide"]}, {"name": "Mine"}],
    ids=str,
)
def test_the_preview_refuses_what_is_no_filter(client, wrong):
    # A name or being the default says nothing of what a search shows.
    response = client.post("/api/search-profiles/preview", json=wrong)

    assert response.status_code == 422
