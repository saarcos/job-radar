"""The roles a search offers as a package of words, and which a text names."""

import pytest

from jobradar.domain.role_words import Role, default_roles, parse_roles, roles_named

ROLES = (
    Role("Backend", ("backend", "back-end", "back end")),
    Role("Data", ("data engineer", "ingeniera de datos")),
    Role("QA", ("QA", "tester")),
)


def test_the_shipped_roles_come_in_the_order_of_the_file():
    names = [role.name for role in default_roles()]

    assert names == [
        "Backend",
        "Frontend",
        "Full-stack",
        "Data",
        "DevOps",
        "QA",
        "Mobile",
        "ML",
    ]


def test_a_role_brings_every_spelling_in_english_and_in_spanish():
    backend = default_roles()[0]

    assert backend.words == (
        "backend",
        "back-end",
        "back end",
        "server-side",
        "lado del servidor",
    )


def test_a_file_is_read_in_its_own_order():
    roles = parse_roles(
        '[[role]]\nname = "QA"\nwords = ["QA", "tester"]\n'
        '[[role]]\nname = "Backend"\nwords = ["backend"]\n'
    )

    assert roles == (Role("QA", ("QA", "tester")), Role("Backend", ("backend",)))


@pytest.mark.parametrize(
    "toml",
    [
        pytest.param('[[role]]\nname = "QA"\nwords = []\n', id="no words"),
        pytest.param('[[role]]\nwords = ["QA"]\n', id="no name"),
        pytest.param(
            '[[role]]\nname = "QA"\nwords = ["QA"]\nlevel = "senior"\n',
            id="unknown field",
        ),
        pytest.param(
            '[[role]]\nname = "Data"\nwords = ["Científico de datos"]\n'
            '[[role]]\nname = "ML"\nwords = ["cientifico de datos"]\n',
            id="a word in two roles, but for its accent and case",
        ),
    ],
)
def test_a_file_that_is_no_list_of_roles_is_refused(toml):
    with pytest.raises(ValueError):
        parse_roles(toml)


@pytest.mark.parametrize(
    ("texts", "named"),
    [
        (["Desarrolladora Back-End"], ["Backend"]),
        (["Ingeniera de Datos"], ["Data"]),
        (["QA engineer", "Backend developer"], ["Backend", "QA"]),
        (["Backendless developer", "Quality lead"], []),
        ([], []),
    ],
)
def test_a_text_names_a_role_by_any_of_its_words_as_the_filter_reads_them(texts, named):
    # Whole words, ignoring case and accents, in the order of the roles.
    assert roles_named(texts, ROLES) == named
