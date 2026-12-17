import pytest

from jobradar.domain.language import Language
from jobradar.domain.numbers import numbers_in


@pytest.mark.parametrize(
    ("text", "language", "expected"),
    [
        ("Reduje la latencia un 40% en 3 servicios.", "es", {40, 3}),
        ("Cut latency by 40% across 3 services.", "en", {40, 3}),
        ("+5 años, 5+ years", "es", {5}),
        ("10x faster", "en", {10}),
        ("Desde 2023-07", "es", {2023, 7}),
    ],
)
def test_digits(text: str, language: Language, expected: set[int]) -> None:
    assert numbers_in(text, language) == expected


@pytest.mark.parametrize("text", ["1200 users", "1,200 users", "1.200 users"])
def test_separators_are_not_part_of_the_number(text: str) -> None:
    assert numbers_in(text, "en") == {1200}


def test_a_sentence_comma_ends_the_number() -> None:
    assert numbers_in("In 2023, 40 users", "en") == {2023, 40}


def test_digits_stuck_to_a_letter_are_names() -> None:
    assert numbers_in("S3, EC2, K8s and B2B", "en") == set()


def test_one_is_never_counted() -> None:
    # 'Un sistema web' is an article, not a quantity: '1 year' would then
    # never match 'un año'.
    assert numbers_in("1 año en un sistema web", "es") == set()
    assert numbers_in("1 year on a web system, one of the best", "en") == set()


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("dos años", {2}),
        ("Dos años", {2}),
        ("once proyectos", {11}),
        ("dieciséis", {16}),
        ("dieciseis", {16}),
        ("veintidós", {22}),
        ("veintiún clientes", {21}),
        ("treinta y dos", {32}),
        ("treinta y un días", {31}),
        ("noventa", {90}),
        ("cien", {100}),
        ("ciento", {100}),
    ],
)
def test_spanish_words(text: str, expected: set[int]) -> None:
    assert numbers_in(text, "es") == expected


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("two years", {2}),
        ("Fifteen", {15}),
        ("twenty-five", {25}),
        ("twenty five", {25}),
        ("thirty-one", {31}),
        ("a hundred", {100}),
    ],
)
def test_english_words(text: str, expected: set[int]) -> None:
    assert numbers_in(text, "en") == expected


def test_words_are_read_in_the_language_of_the_text() -> None:
    # 'Once' is 11 in Spanish and 'one time' in English.
    assert numbers_in("once deployed", "en") == set()
    # 'Ten' is a verb in Spanish.
    assert numbers_in("ten en cuenta", "es") == set()


def test_a_number_word_inside_another_word_is_not_a_number() -> None:
    assert numbers_in("someone often trains", "en") == set()
    assert numbers_in("los doscientos", "es") == set()
