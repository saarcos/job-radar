import pytest

from jobradar.domain.tech_vocabulary import TechVocabulary, default_vocabulary

SMALL = TechVocabulary.parse(
    """
javascript = { names = ["JavaScript", "JS"] }
java = { names = ["Java"] }
c = { names = ["C"], case_sensitive = true }
cpp = { names = ["C++"] }
csharp = { names = ["C#"] }
objective_c = { names = ["Objective-C"] }
go = { names = ["Go", "Golang"], case_sensitive = true, not_in = ["Go-to-market"] }
git = { names = ["Git"] }
github = { names = ["GitHub"] }
python = { names = ["Python"] }
fastapi = { names = ["FastAPI"], implies = ["python"] }
postgresql = { names = ["PostgreSQL", "Postgres"] }
nodejs = { names = ["Node.js", "Node"], implies = ["javascript"] }
react = { names = ["React"], implies = ["javascript"] }
nextjs = { names = ["Next.js"], implies = ["react"] }
dotnet = { names = [".NET", "ASP.NET"], implies = ["csharp"] }
"""
)


def test_finds_each_technology_a_text_names() -> None:
    found = SMALL.find("Built the API in FastAPI on PostgreSQL.")

    assert found == {"fastapi", "postgresql"}


def test_any_of_its_names_finds_a_technology() -> None:
    assert SMALL.find("Golang services on Postgres") == {"go", "postgresql"}


def test_names_are_found_in_any_case() -> None:
    assert SMALL.find("fastapi and POSTGRESQL") == {"fastapi", "postgresql"}


def test_a_case_sensitive_name_needs_its_case() -> None:
    assert SMALL.find("Written in Go") == {"go"}
    assert SMALL.find("We go live on Monday") == set()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("JavaScript", {"javascript"}),
        ("GitHub", {"github"}),
        ("C# and C++", {"csharp", "cpp"}),
        ("Objective-C", {"objective_c"}),
        ("Node.js", {"nodejs"}),
        ("Next.js", {"nextjs"}),
        ("ASP.NET", {"dotnet"}),
        ("Pythonic", set()),
    ],
)
def test_a_name_is_found_only_as_a_whole_word(text: str, expected: set[str]) -> None:
    assert SMALL.find(text) == expected


def test_mentioned_is_in_the_order_of_the_text_and_once_each() -> None:
    text = "Postgres and Python. Our Python runs on PostgreSQL, with Git."

    assert SMALL.mentioned(text) == ["postgresql", "python", "git"]


def test_a_name_inside_a_phrase_that_is_not_about_it_is_not_found() -> None:
    assert SMALL.find("Our Go-to-market strategy") == set()
    assert SMALL.find("Go-to-Market tools, written in Go") == {"go"}


def test_names_followed_by_punctuation_are_found() -> None:
    assert SMALL.find("Python, Java. C (embedded); Go-based") == {
        "python",
        "java",
        "c",
        "go",
    }


def test_implied_follows_the_chain() -> None:
    assert SMALL.implied({"nextjs"}) == {"nextjs", "react", "javascript"}


def test_implied_keeps_what_implies_nothing() -> None:
    assert SMALL.implied({"postgresql", "fastapi"}) == {
        "postgresql",
        "fastapi",
        "python",
    }


def test_name_is_the_first_of_its_names() -> None:
    assert SMALL.name("postgresql") == "PostgreSQL"


def test_with_names_adds_what_it_does_not_recognize() -> None:
    vocabulary = SMALL.with_names(["Odoo", "Python 3.12"])

    assert vocabulary.find("Customized Odoo with Python") == {"stack:odoo", "python"}
    assert vocabulary.name("stack:odoo") == "Odoo"


def test_with_names_leaves_the_vocabulary_as_it_was() -> None:
    SMALL.with_names(["Odoo"])

    assert SMALL.find("Odoo") == set()


def test_with_names_adds_a_name_once() -> None:
    vocabulary = SMALL.with_names(["Odoo", "odoo"])

    assert vocabulary.find("Odoo") == {"stack:odoo"}


def test_with_names_skips_a_known_name_in_another_case() -> None:
    assert SMALL.with_names(["golang"]) is SMALL


def test_named_by_reads_a_whole_entry_in_any_case() -> None:
    assert SMALL.named_by("golang") == {"go"}
    assert SMALL.named_by("Python 3.12") == {"python"}
    assert SMALL.named_by("Odoo") == set()


def test_an_implied_technology_must_exist() -> None:
    with pytest.raises(ValueError, match="kotlin"):
        TechVocabulary.parse('java = { names = ["Java"], implies = ["kotlin"] }')


def test_a_name_belongs_to_one_technology() -> None:
    with pytest.raises(ValueError, match="names both postgresql and postgres"):
        TechVocabulary.parse(
            """
postgresql = { names = ["PostgreSQL", "Postgres"] }
postgres = { names = ["postgres"] }
"""
        )


def test_a_technology_has_a_name() -> None:
    with pytest.raises(ValueError, match="java"):
        TechVocabulary.parse("java = { names = [] }")


def test_the_shipped_vocabulary_finds_each_technology_by_each_name() -> None:
    vocabulary = default_vocabulary()

    for key in vocabulary.keys():
        for name in vocabulary.names(key):
            assert vocabulary.find(f"Used {name} daily") == {key}, name


@pytest.mark.parametrize(
    "text",
    [
        "lead C-level conversations",
        "insights to C-Suite executives",
        "reports to the C level",
        "TRM is a Series C company",
        "our Go-to-Market team",
        "a go to market strategy; Go To Market plans",
        "algorithms, R & D, testing",
        "Adobe Express",
    ],
)
def test_the_shipped_vocabulary_finds_nothing_in(text: str) -> None:
    assert default_vocabulary().find(text) == set()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("FastAPI", {"fastapi", "python", "pydantic"}),
        ("Next.js", {"nextjs", "react", "javascript"}),
        ("Supabase", {"supabase", "postgresql", "sql"}),
        ("AWS Lambda", {"aws_lambda", "aws"}),
        ("postgre", {"postgresql", "sql"}),
    ],
)
def test_the_shipped_vocabulary_implies(text: str, expected: set[str]) -> None:
    vocabulary = default_vocabulary()

    assert vocabulary.implied(vocabulary.find(text)) == expected
