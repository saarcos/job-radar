"""The rules the database itself enforces on the facts (IMPLEMENTATION.md §2.2).

Plain SQL on a migrated database, not the models: what is tested is what the
migrations created. Nothing is committed, so closing the session undoes it.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

INSERT_PROFILE = text(
    "INSERT INTO profile (id, full_name, headline, location, email, facts_language)"
    " VALUES (:id, 'Ada Example', 'Developer', 'Remote', 'ada@example.com', 'en')"
)


def insert_experience(session: Session, start_date: str, end_date: str | None) -> int:
    return session.execute(
        text(
            "INSERT INTO experiences (role, company, start_date, end_date, sort_order)"
            " VALUES ('Developer', 'Acme', :start_date, :end_date, 0) RETURNING id"
        ),
        {"start_date": start_date, "end_date": end_date},
    ).scalar_one()


def test_there_is_only_one_profile(session: Session):
    session.execute(INSERT_PROFILE, {"id": 1})

    with pytest.raises(IntegrityError, match="ck_profile_single_row"):
        session.execute(INSERT_PROFILE, {"id": 2})


def test_an_experience_cannot_end_before_it_starts(session: Session):
    with pytest.raises(IntegrityError, match="ck_experiences_dates"):
        insert_experience(session, "2024-05-01", "2024-04-01")


def test_an_experience_can_be_the_current_one(session: Session):
    insert_experience(session, "2024-05-01", None)


def test_deleting_an_experience_deletes_only_its_bullets(session: Session):
    deleted = insert_experience(session, "2023-01-01", "2024-01-01")
    kept = insert_experience(session, "2024-02-01", None)
    for experience_id in (deleted, kept):
        session.execute(
            text(
                "INSERT INTO experience_bullets (experience_id, text, sort_order)"
                " VALUES (:id, 'Built 3 APIs', 0)"
            ),
            {"id": experience_id},
        )

    session.execute(text("DELETE FROM experiences WHERE id = :id"), {"id": deleted})

    owners = session.scalars(text("SELECT experience_id FROM experience_bullets")).all()
    assert owners == [kept]


def test_deleting_a_project_deletes_only_its_bullets(session: Session):
    deleted, kept = session.scalars(
        text(
            "INSERT INTO projects (name, sort_order) VALUES ('Old', 0), ('New', 1)"
            " RETURNING id"
        )
    ).all()
    for project_id in (deleted, kept):
        session.execute(
            text(
                "INSERT INTO project_bullets (project_id, text, sort_order)"
                " VALUES (:id, 'Built 3 APIs', 0)"
            ),
            {"id": project_id},
        )

    session.execute(text("DELETE FROM projects WHERE id = :id"), {"id": deleted})

    owners = session.scalars(text("SELECT project_id FROM project_bullets")).all()
    assert owners == [kept]
