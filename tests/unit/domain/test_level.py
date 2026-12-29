import pytest

from jobradar.domain.level import accepts_beginners, takes_beginners


@pytest.mark.parametrize(
    ("title", "text", "hint"),
    [
        ("Junior Developer", None, None),
        ("Data Engineer Intern", None, None),
        ("Graduate Software Engineer", None, None),
        ("Desarrolladora Jr.", None, None),
        ("Pasantía en datos", None, None),
        ("Software Engineer I", None, None),
        ("Software Developer - Junior to Senior", None, None),
        ("Developer", None, "junior"),
        ("Developer", "At least 2 years of experience.", None),
        # The text knows better than its source.
        ("Developer", "1+ years of experience.", "semi_senior"),
    ],
)
def test_it_takes_beginners(title, text, hint):
    assert takes_beginners(title, text, hint)


@pytest.mark.parametrize(
    ("title", "text", "hint"),
    [
        ("Developer", None, None),
        ("Developer", None, "semi_senior"),
        ("Developer", "At least 3 years of experience.", None),
        ("Junior Developer", "At least 3 years of experience.", "junior"),
        ("Senior Developer", "At least 2 years of experience.", None),
        ("Internship Program Manager", None, None),
        ("Software Engineer II", None, None),
        ("I-0001 Java Developer", None, None),
        ("Internal Tools Developer", None, None),
    ],
)
def test_it_does_not_take_them_or_does_not_say(title, text, hint):
    assert not takes_beginners(title, text, hint)


@pytest.mark.parametrize(
    ("levels", "accepts"),
    [
        ((), True),
        (("junior", "semi_senior"), True),
        (("no_experience",), True),
        (("semi_senior",), False),
        (("senior", "expert"), False),
    ],
)
def test_only_some_would_take_the_job_of_a_beginner(levels, accepts):
    assert accepts_beginners(levels) is accepts
