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
                    {"id": 3, "text": "Built 3 APIs"},
                    {"id": 2, "text": "Cut costs 30%"},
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
                "bullets": [{"id": 1, "text": "Wrote tests"}],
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
                "bullets": [{"id": 2, "text": "First"}, {"id": 1, "text": "Second"}],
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
