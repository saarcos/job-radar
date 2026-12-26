"""The endpoints of the user's facts, against a real Postgres."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    CertificationRow,
    EducationRow,
    ExperienceBulletRow,
    ExperienceRow,
    ProjectBulletRow,
    ProjectRow,
    SkillRow,
)

EMPTY = {
    "profile": None,
    "experiences": [],
    "projects": [],
    "education": [],
    "skills": [],
    "certifications": [],
}
PROFILE = {
    "full_name": "Ada Example",
    "headline": "Backend developer",
    "location": "Lima, Peru",
    "email": "ada@example.com",
    "phone": "+51 1 555 0100",
    "links": [
        {"label": "GitHub", "url": "https://github.com"},
        {"label": "Blog", "url": "http://ada.example/blog?lang=en"},
    ],
    "facts_language": "en",
    "summary": "Builds APIs.",
}
SKILLS = [
    {"category": "Backend", "name": "Python"},
    {"category": "Languages", "name": "Spanish (native)"},
    {"category": "Backend", "name": "FastAPI"},
]


def facts(client: TestClient) -> dict:
    response = client.get("/api/facts")
    assert response.status_code == 200, response.text
    return response.json()


def without_ids(items: list[dict]) -> list[dict]:
    return [{k: v for k, v in item.items() if k != "id"} for item in items]


# Reading


def test_without_facts_there_is_no_profile_and_every_list_is_empty(client):
    assert facts(client) == EMPTY


# Stored out of order on purpose: the position decides, and the id only
# between two facts with the same one.
def test_the_facts_come_in_the_order_of_the_resume(client, session: Session):
    session.add_all(
        [
            ExperienceRow(
                role="Developer",
                company="Acme",
                start_date="2023-02",
                end_date="2023-06",
                sort_order=1,
                bullets=[ExperienceBulletRow(text="Wrote tests", sort_order=0)],
            ),
            ExperienceRow(
                role="Lead",
                company="Globex",
                location="Remote",
                start_date="2023-07",
                stack=["Python", "FastAPI"],
                sort_order=0,
                bullets=[
                    ExperienceBulletRow(text="Cut costs 30%", sort_order=1),
                    ExperienceBulletRow(text="Built 3 APIs", sort_order=0),
                ],
            ),
        ]
    )
    session.flush()
    session.add_all(
        [
            ProjectRow(
                name="Radar",
                kind="Personal project",
                repo_url="https://code.example/radar",
                live_url="https://radar.example",
                stack=["React"],
                sort_order=0,
                bullets=[
                    ProjectBulletRow(text="Second", sort_order=1),
                    ProjectBulletRow(text="First", sort_order=0),
                ],
            ),
            EducationRow(
                degree="Computer Science",
                institution="Example University",
                location="Lima",
                graduation_date="2022-12",
                sort_order=0,
            ),
            SkillRow(category="Backend", name="Python", sort_order=5),
            CertificationRow(
                name="Cloud Basics",
                issuer="Example Cloud",
                issued_date="2021-01",
                url="https://certs.example/1",
                sort_order=0,
            ),
        ]
    )
    session.flush()
    session.add_all(
        [
            ProjectRow(name="Untitled", sort_order=0),
            EducationRow(degree="Master", institution="Example", sort_order=0),
            SkillRow(category="Backend", name="Go", sort_order=5),
            SkillRow(category="Languages", name="Spanish", sort_order=2),
            CertificationRow(name="Scrum", issuer="Example Agile", sort_order=0),
        ]
    )
    session.commit()

    assert facts(client) == {
        "profile": None,
        "experiences": [
            {
                "id": 2,
                "role": "Lead",
                "company": "Globex",
                "location": "Remote",
                "start_date": "2023-07",
                "end_date": None,
                "stack": ["Python", "FastAPI"],
                "bullets": [
                    {"id": 3, "text": "Built 3 APIs", "added": False},
                    {"id": 2, "text": "Cut costs 30%", "added": False},
                ],
            },
            {
                "id": 1,
                "role": "Developer",
                "company": "Acme",
                "location": None,
                "start_date": "2023-02",
                "end_date": "2023-06",
                "stack": [],
                "bullets": [{"id": 1, "text": "Wrote tests", "added": False}],
            },
        ],
        "projects": [
            {
                "id": 1,
                "name": "Radar",
                "kind": "Personal project",
                "repo_url": "https://code.example/radar",
                "live_url": "https://radar.example",
                "stack": ["React"],
                "bullets": [
                    {"id": 2, "text": "First", "added": False},
                    {"id": 1, "text": "Second", "added": False},
                ],
            },
            {
                "id": 2,
                "name": "Untitled",
                "kind": None,
                "repo_url": None,
                "live_url": None,
                "stack": [],
                "bullets": [],
            },
        ],
        "education": [
            {
                "id": 1,
                "degree": "Computer Science",
                "institution": "Example University",
                "location": "Lima",
                "graduation_date": "2022-12",
            },
            {
                "id": 2,
                "degree": "Master",
                "institution": "Example",
                "location": None,
                "graduation_date": None,
            },
        ],
        "skills": [
            {"id": 3, "category": "Languages", "name": "Spanish"},
            {"id": 1, "category": "Backend", "name": "Python"},
            {"id": 2, "category": "Backend", "name": "Go"},
        ],
        "certifications": [
            {
                "id": 1,
                "name": "Cloud Basics",
                "issuer": "Example Cloud",
                "issued_date": "2021-01",
                "url": "https://certs.example/1",
            },
            {
                "id": 2,
                "name": "Scrum",
                "issuer": "Example Agile",
                "issued_date": None,
                "url": None,
            },
        ],
    }


# The profile


def test_the_profile_is_stored_as_sent(client):
    response = client.put("/api/profile", json=PROFILE)

    assert response.status_code == 200
    assert response.json() == PROFILE
    assert facts(client) == {**EMPTY, "profile": PROFILE}


def test_saving_the_profile_again_replaces_it(client):
    client.put("/api/profile", json=PROFILE)
    other = {
        "full_name": "Grace Example",
        "headline": "Data engineer",
        "location": "Quito",
        "email": "grace@example.com",
        "phone": None,
        "links": [],
        "facts_language": "es",
        "summary": None,
    }

    response = client.put("/api/profile", json=other)

    assert response.status_code == 200
    assert response.json() == other
    assert facts(client)["profile"] == other


def test_the_profile_is_stored_without_the_spaces_around_its_texts(client):
    spaced = {
        "full_name": " Ada Example ",
        "email": " ada@example.com ",
        "links": [{"label": " GitHub ", "url": " https://github.com "}],
    }

    client.put("/api/profile", json=PROFILE | spaced)

    assert facts(client)["profile"] == {
        **PROFILE,
        "links": [{"label": "GitHub", "url": "https://github.com"}],
    }


@pytest.mark.parametrize(
    "wrong",
    [
        {"nickname": "Ada"},
        {"full_name": " "},
        {"headline": ""},
        {"location": ""},
        {"email": "ada"},
        {"email": "ada@ example.com"},
        {"phone": ""},
        {"links": [{"label": "", "url": "https://github.com"}]},
        {"links": [{"label": "GitHub"}]},
        {"links": [{"label": "GitHub", "url": "github.com/ada"}]},
        {"links": [{"label": "GitHub", "url": "javascript:alert(1)"}]},
        {"facts_language": "pt"},
        {"summary": ""},
    ],
    ids=str,
)
def test_a_wrong_profile_is_a_422_and_stores_nothing(client, wrong):
    client.put("/api/profile", json=PROFILE)

    response = client.put("/api/profile", json=PROFILE | wrong)

    assert response.status_code == 422
    assert facts(client)["profile"] == PROFILE


# Left out, a field would be erased without anyone asking for it.
@pytest.mark.parametrize("field", PROFILE)
def test_a_profile_without_one_of_its_fields_is_a_422(client, field):
    client.put("/api/profile", json=PROFILE)
    body = {key: value for key, value in PROFILE.items() if key != field}

    response = client.put("/api/profile", json=body)

    assert response.status_code == 422
    assert facts(client)["profile"] == PROFILE


# Skills


def test_the_skills_are_stored_in_the_order_sent(client):
    response = client.put("/api/skills", json=SKILLS)

    assert response.status_code == 200
    assert without_ids(response.json()) == SKILLS
    assert facts(client) == {**EMPTY, "skills": response.json()}


def test_saving_the_skills_again_replaces_them_all(client):
    client.put("/api/skills", json=SKILLS)
    others = [
        {"category": "Tools", "name": "Docker"},
        {"category": "Backend", "name": "Python"},
    ]

    client.put("/api/skills", json=others)

    assert without_ids(facts(client)["skills"]) == others


def test_saving_no_skills_removes_them_all(client):
    client.put("/api/skills", json=SKILLS)

    response = client.put("/api/skills", json=[])

    assert (response.status_code, response.json()) == (200, [])
    assert facts(client) == EMPTY


@pytest.mark.parametrize(
    "wrong",
    [
        {"category": "Tools"},
        {"name": "Docker"},
        {"category": " ", "name": "Docker"},
        {"category": "Tools", "name": ""},
        {"category": "Tools", "name": "Docker", "level": "expert"},
    ],
    ids=str,
)
def test_one_wrong_skill_is_a_422_and_stores_none(client, wrong):
    client.put("/api/skills", json=SKILLS)
    skill = {"category": "Tools", "name": "Git"}

    response = client.put("/api/skills", json=[skill, wrong])

    assert response.status_code == 422
    assert without_ids(facts(client)["skills"]) == SKILLS


# Jobs, projects, education and certifications: the same four operations each

ITEMS = {
    "experiences": {
        "role": "Lead",
        "company": "Globex",
        "location": "Remote",
        "start_date": "2023-07",
        "end_date": None,
        "stack": ["Python", "FastAPI"],
        "bullets": ["Built 3 APIs", "Cut costs 30%", "Automated releases"],
    },
    "projects": {
        "name": "Radar",
        "kind": "Personal project",
        "repo_url": "https://code.example/radar",
        "live_url": "https://radar.example",
        "stack": ["React"],
        "bullets": ["Wrote the API", "Drew the screen"],
    },
    "education": {
        "degree": "Computer Science",
        "institution": "Example University",
        "location": "Lima",
        "graduation_date": "2022-12",
    },
    "certifications": {
        "name": "Cloud Basics",
        "issuer": "Example Cloud",
        "issued_date": "2021-01",
        "url": "https://certs.example/1",
    },
}
# Nothing in common with the ones above, and null or empty where it can be.
OTHERS = {
    "experiences": {
        "role": "Developer",
        "company": "Acme",
        "location": None,
        "start_date": "2022-01",
        "end_date": "2023-06",
        "stack": [],
        "bullets": ["Wrote tests"],
    },
    "projects": {
        "name": "Untitled",
        "kind": None,
        "repo_url": None,
        "live_url": None,
        "stack": [],
        "bullets": [],
    },
    "education": {
        "degree": "Master",
        "institution": "Another University",
        "location": None,
        "graduation_date": None,
    },
    "certifications": {
        "name": "Scrum",
        "issuer": "Example Agile",
        "issued_date": None,
        "url": None,
    },
}
every_section = pytest.mark.parametrize("section", ITEMS)


def add(client: TestClient, section: str, body: dict) -> dict:
    response = client.post(f"/api/{section}", json=body)
    assert response.status_code == 201, response.text
    return response.json()


def add_three(client: TestClient, section: str) -> list[dict]:
    bodies = [ITEMS[section], OTHERS[section], ITEMS[section]]
    return [add(client, section, body) for body in bodies]


def as_sent(item: dict) -> dict:
    """The item without its id, nor those of its bullets."""
    (sent,) = without_ids([item])
    if "bullets" in sent:
        sent["bullets"] = [bullet["text"] for bullet in sent["bullets"]]
    return sent


@every_section
def test_a_new_item_is_stored_as_sent(client, section):
    item = add(client, section, ITEMS[section])

    assert as_sent(item) == ITEMS[section]
    assert facts(client) == {**EMPTY, section: [item]}


@every_section
def test_a_new_item_goes_last(client, section):
    first, second = (add(client, section, body[section]) for body in (ITEMS, OTHERS))
    client.put(f"/api/{section}/order", json=[second["id"], first["id"]])

    third = add(client, section, ITEMS[section])

    assert facts(client)[section] == [second, first, third]


@every_section
def test_replacing_an_item_changes_all_of_it_but_its_place(client, section):
    first, second, third = add_three(client, section)

    response = client.put(f"/api/{section}/{first['id']}", json=OTHERS[section])

    replaced = response.json()
    assert response.status_code == 200
    assert (replaced["id"], as_sent(replaced)) == (first["id"], OTHERS[section])
    assert facts(client)[section] == [replaced, second, third]


@every_section
def test_deleting_an_item_leaves_the_others(client, section):
    first, second, third = add_three(client, section)

    response = client.delete(f"/api/{section}/{second['id']}")

    assert (response.status_code, response.content) == (204, b"")
    assert facts(client)[section] == [first, third]


@every_section
def test_the_items_can_be_put_in_another_order(client, section):
    first, second, third = add_three(client, section)
    order = [third["id"], first["id"], second["id"]]

    response = client.put(f"/api/{section}/order", json=order)

    assert (response.status_code, response.content) == (204, b"")
    assert facts(client)[section] == [third, first, second]


# The screen had an old list: applying it would lose a place, or make one up.
@pytest.mark.parametrize(
    "ids", [[], [3, 2], [4, 3, 2, 1], [3, 2, 4], [3, 2, 1, 1]], ids=str
)
def test_an_order_without_exactly_the_stored_items_is_a_409(client, ids):
    items = add_three(client, "experiences")

    response = client.put("/api/experiences/order", json=ids)

    assert response.status_code == 409
    assert response.json() == {
        "detail": "the list has changed since it was read; reload it and try again"
    }
    assert facts(client)["experiences"] == items


@pytest.mark.parametrize(
    ("section", "name"),
    [
        ("experiences", "experience"),
        ("projects", "project"),
        ("education", "education"),
        ("certifications", "certification"),
    ],
)
def test_an_unknown_item_is_a_404(client, section, name):
    replaced = client.put(f"/api/{section}/999", json=ITEMS[section])
    deleted = client.delete(f"/api/{section}/999")

    for response in (replaced, deleted):
        assert response.status_code == 404
        assert response.json() == {"detail": f"{name} 999 not found"}


def test_a_job_can_start_and_end_in_the_same_month(client):
    month = {"start_date": "2024-05", "end_date": "2024-05"}

    item = add(client, "experiences", ITEMS["experiences"] | month)

    assert (item["start_date"], item["end_date"]) == ("2024-05", "2024-05")


@pytest.mark.parametrize(
    ("section", "wrong"),
    [
        ("experiences", {"sort_order": 0}),
        ("experiences", {"role": " "}),
        ("experiences", {"company": ""}),
        ("experiences", {"location": ""}),
        ("experiences", {"start_date": None}),
        ("experiences", {"start_date": "2023-07-15"}),
        ("experiences", {"start_date": "2023-13"}),
        ("experiences", {"start_date": "2023-00"}),
        ("experiences", {"start_date": "0203-07"}),
        ("experiences", {"end_date": "2023-06"}),
        ("experiences", {"end_date": "present"}),
        ("experiences", {"stack": [""]}),
        ("experiences", {"bullets": ["Built 3 APIs", " "]}),
        ("projects", {"sort_order": 0}),
        ("projects", {"name": ""}),
        ("projects", {"kind": ""}),
        ("projects", {"repo_url": "code.example/radar"}),
        ("projects", {"live_url": ""}),
        ("projects", {"stack": [" "]}),
        ("projects", {"bullets": [""]}),
        ("education", {"sort_order": 0}),
        ("education", {"degree": ""}),
        ("education", {"institution": " "}),
        ("education", {"location": ""}),
        ("education", {"graduation_date": "2022"}),
        ("certifications", {"sort_order": 0}),
        ("certifications", {"name": ""}),
        ("certifications", {"issuer": ""}),
        ("certifications", {"issued_date": "01/2021"}),
        ("certifications", {"url": "certs.example/1"}),
    ],
    ids=str,
)
def test_a_wrong_item_is_a_422_and_stores_nothing(client, section, wrong):
    item = add(client, section, ITEMS[section])
    body = ITEMS[section] | wrong

    created = client.post(f"/api/{section}", json=body)
    replaced = client.put(f"/api/{section}/{item['id']}", json=body)

    assert (created.status_code, replaced.status_code) == (422, 422)
    assert facts(client)[section] == [item]


# As in the profile: left out, the bullets of a job would be erased.
@pytest.mark.parametrize(
    ("section", "field"),
    [(section, field) for section, item in ITEMS.items() for field in item],
)
def test_an_item_without_one_of_its_fields_is_a_422(client, section, field):
    item = add(client, section, ITEMS[section])
    body = {key: value for key, value in ITEMS[section].items() if key != field}

    response = client.put(f"/api/{section}/{item['id']}", json=body)

    assert response.status_code == 422
    assert facts(client)[section] == [item]
