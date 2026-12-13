"""How resumes are stored (IMPLEMENTATION.md §2.2, decision 7).

On a migrated database. Nothing is committed, so closing the session undoes
it.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import ResumeVersionRow


def insert_posting(session: Session) -> int:
    return session.execute(
        text(
            "INSERT INTO job_postings (canonical_key, company, title, url)"
            " VALUES ('acme|developer', 'Acme', 'Developer', 'https://example.com/1')"
            " RETURNING id"
        )
    ).scalar_one()


def add_version(session: Session, job_posting_id: int) -> ResumeVersionRow:
    version = ResumeVersionRow(
        job_posting_id=job_posting_id,
        language="en",
        content_json={"headline": "Developer"},
        facts_json={"profile": {"full_name": "Ada Example"}},
        validation_json=None,
    )
    session.add(version)
    session.flush()
    return version


def test_regenerating_a_resume_keeps_the_previous_one(session: Session):
    posting = insert_posting(session)

    first = add_version(session, posting)
    second = add_version(session, posting)

    assert session.scalars(
        text("SELECT id FROM resume_versions ORDER BY id")
    ).all() == [first.id, second.id]


# None in a JSON column can be stored as the JSON value null, which is not SQL
# NULL: "WHERE validation_json IS NULL" would then miss it without any error.
def test_a_resume_not_validated_yet_has_no_validation(session: Session):
    add_version(session, insert_posting(session))

    not_validated = session.scalar(
        text("SELECT count(*) FROM resume_versions WHERE validation_json IS NULL")
    )
    assert not_validated == 1


def test_a_resume_sent_with_an_application_cannot_be_deleted(session: Session):
    posting = insert_posting(session)
    sent = add_version(session, posting)
    session.execute(
        text(
            "INSERT INTO applications (job_posting_id, resume_version_id, status)"
            " VALUES (:posting, :version, 'applied')"
        ),
        {"posting": posting, "version": sent.id},
    )

    with pytest.raises(
        IntegrityError, match="fk_applications_resume_version_id_resume_versions"
    ):
        session.execute(text("DELETE FROM resume_versions"))
