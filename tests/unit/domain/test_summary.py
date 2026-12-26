import pytest
from pydantic import ValidationError

from jobradar.domain.summary import PostingSummary, text_digest


def summary(**fields) -> PostingSummary:
    unsaid = dict.fromkeys(PostingSummary.model_fields, "")
    whole = unsaid | {"work": "Build APIs.", "requirements": []}
    return PostingSummary.model_validate(whole | fields)


# A model does not always count: the first five are the ones that matter most.
def test_the_requirements_are_the_first_five():
    read = summary(requirements=["one", "two", "three", "four", "five", "six"])

    assert read.requirements == ["one", "two", "three", "four", "five"]


def test_the_conditions_are_the_ones_the_posting_states():
    read = summary(
        on_call=" One week in six ", hours="", contract="6 months", place="US"
    )

    assert read.conditions == ["6 months", "One week in six"]
    assert summary().conditions == []


def test_blank_lines_do_not_count():
    read = summary(work=" Build APIs. ", requirements=["", " Python ", "  "])

    assert read.work == "Build APIs."
    assert read.requirements == ["Python"]


@pytest.mark.parametrize("work", ["", "  "])
def test_a_summary_that_does_not_say_the_work_is_not_one(work: str):
    with pytest.raises(ValidationError):
        summary(work=work)


def test_a_text_is_told_from_another_by_any_change():
    assert text_digest("Python, remote.") == text_digest("Python, remote.")
    assert text_digest("Python, remote.") != text_digest("Python, remote")
    assert len(text_digest("Año")) == 64
