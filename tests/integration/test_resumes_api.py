"""The resume as a PDF, against a real Postgres."""

from io import BytesIO

import pytest
from fastapi.testclient import TestClient
from pypdf import PdfReader

PROFILE = {
    "full_name": "Ada Example",
    "headline": "Backend developer",
    "location": "Lima, Peru",
    "email": "ada@example.com",
    "phone": None,
    "links": [],
    "facts_language": "en",
    "summary": None,
}
DEGREE = {
    "degree": "Software Engineering",
    "institution": "Demo University",
    "location": None,
    "graduation_date": None,
}


def test_without_a_profile_there_is_no_resume(client: TestClient):
    response = client.get("/api/resume-versions/base.pdf")

    assert response.status_code == 409
    assert "profile" in response.json()["detail"]


@pytest.mark.parametrize(
    ("language", "heading"), [("en", "EDUCATION"), ("es", "EDUCACIÓN")]
)
def test_the_base_resume_is_a_pdf_in_the_language_of_the_facts(
    client: TestClient, language: str, heading: str
):
    client.put("/api/profile", json={**PROFILE, "facts_language": language})
    client.post("/api/education", json=DEGREE)

    response = client.get("/api/resume-versions/base.pdf")

    assert response.status_code == 200, response.text
    assert response.headers["content-type"] == "application/pdf"
    assert response.headers["content-disposition"] == (
        f'attachment; filename="cv-{language}.pdf"'
    )
    text = PdfReader(BytesIO(response.content)).pages[0].extract_text()
    for expected in ["Ada Example", "Software Engineering", heading]:
        assert expected in text
