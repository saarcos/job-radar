import pytest
from pydantic import ValidationError

from jobradar.domain.interest import Interest


def test_the_spaces_around_a_text_do_not_count():
    assert Interest(text="\n I build APIs. ").text == "I build APIs."


@pytest.mark.parametrize("text", ["", " \n "])
def test_an_answer_with_no_text_is_not_one(text: str):
    with pytest.raises(ValidationError):
        Interest(text=text)
