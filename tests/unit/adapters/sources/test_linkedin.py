import json

import pytest

from jobradar.adapters.sources import linkedin, sources_for

DESCRIPTION = (
    "<p><strong>About the role</strong></p>"
    "<ul><li>You will build our API with Python.</li>"
    "<li>You will work with the data team.</li></ul>"
)


def posting(**changes):
    read = {
        "title": "Backend Engineer",
        "company": "Acme",
        "location": "Quito, Pichincha, Ecuador",
        "workplace_type": "Remote",
        "description_html": DESCRIPTION,
    }
    return read | changes


def job(**changes):
    return linkedin.to_job(linkedin.raw_job("4012345678", posting(**changes)))


# The extension reads one posting at a time: there is nothing to fetch.
def test_no_sync_fetches_it():
    assert linkedin.SLUG not in {source.slug for source in sources_for(None)}


def test_the_link_is_made_from_the_id():
    raw = linkedin.raw_job("4012345678", posting())

    assert raw.external_id == "4012345678"
    assert raw.url == "https://www.linkedin.com/jobs/view/4012345678/"
    assert linkedin.to_job(raw).url == raw.url


def test_the_payload_is_what_was_read_and_can_be_stored_as_json():
    raw = linkedin.raw_job("4012345678", posting())

    assert json.loads(json.dumps(raw.payload)) == posting()


def test_a_posting_keeps_what_the_page_says():
    mapped = job()

    assert mapped.title == "Backend Engineer"
    assert mapped.company == "Acme"
    assert mapped.region_hint == "Quito, Pichincha, Ecuador"
    assert mapped.remote_modality == "Remote"
    assert mapped.language == "en"
    assert mapped.source_slug == "linkedin"


def test_the_description_is_markdown():
    description = job().description_md

    assert description is not None
    assert description.startswith("**About the role**")
    assert "- You will build our API with Python." in description
    assert "<" not in description


def test_what_the_page_does_not_say_for_certain_is_none():
    mapped = job()

    assert mapped.eligibility is None
    assert mapped.posted_at is None
    assert mapped.expires_at is None
    assert mapped.salary_raw is None
    assert mapped.seniority_hint is None
    assert mapped.applications_count is None


@pytest.mark.parametrize("missing", [None, ""])
def test_a_missing_place_or_workplace_is_none(missing):
    mapped = job(location=missing, workplace_type=missing)

    assert mapped.region_hint is None
    assert mapped.remote_modality is None
