"""The numbers a text states, written as digits or as words.

The validator compares them between a text and the one it was adapted from,
which may be in the other language: 'dos años' and '2 years' state the same 2.
"""

import re
from collections.abc import Mapping
from dataclasses import dataclass

from jobradar.domain.language import Language
from jobradar.domain.normalize import fold

# Digits, '20k' included, or a word. Digits after a letter are part of a name:
# S3, EC2, K8s. Separators inside are dropped, so 1,200, 1.200 and 1200 are the
# same; a decimal comes out as digits only (3.5 is 35), which still matches
# itself in the other language.
_TOKEN = re.compile(r"(?<!\w)\d+(?:[.,]\d+)*(?:k(?!\w))?|[^\W\d_]+")

# Folded: words are compared that way. One is left out, here and as digits: 'un
# sistema', 'one of', 'a team' are no quantity. It is counted only after a ten,
# as in 'treinta y uno'.
_SPANISH_UNITS = {
    "dos": 2,
    "tres": 3,
    "cuatro": 4,
    "cinco": 5,
    "seis": 6,
    "siete": 7,
    "ocho": 8,
    "nueve": 9,
}
_SPANISH = {
    **_SPANISH_UNITS,
    "diez": 10,
    "once": 11,
    "doce": 12,
    "trece": 13,
    "catorce": 14,
    "quince": 15,
    "dieciseis": 16,
    "diecisiete": 17,
    "dieciocho": 18,
    "diecinueve": 19,
    "veinte": 20,
    "veintiun": 21,
    "veintiuno": 21,
    "veintiuna": 21,
    "veintidos": 22,
    "veintitres": 23,
    "veinticuatro": 24,
    "veinticinco": 25,
    "veintiseis": 26,
    "veintisiete": 27,
    "veintiocho": 28,
    "veintinueve": 29,
    "treinta": 30,
    "cuarenta": 40,
    "cincuenta": 50,
    "sesenta": 60,
    "setenta": 70,
    "ochenta": 80,
    "noventa": 90,
    "cien": 100,
    "ciento": 100,
    "doscientos": 200,
    "doscientas": 200,
    "trescientos": 300,
    "trescientas": 300,
    "cuatrocientos": 400,
    "cuatrocientas": 400,
    "quinientos": 500,
    "quinientas": 500,
    "seiscientos": 600,
    "seiscientas": 600,
    "setecientos": 700,
    "setecientas": 700,
    "ochocientos": 800,
    "ochocientas": 800,
    "novecientos": 900,
    "novecientas": 900,
    "mil": 1_000,
    "millon": 1_000_000,
}
_SPANISH_TENS = frozenset(
    {"treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"}
)
_SPANISH_AFTER_TEN = {**_SPANISH_UNITS, "un": 1, "uno": 1, "una": 1}
_SPANISH_MULTIPLIERS = {
    "mil": 1_000,
    "millon": 1_000_000,
    "millones": 1_000_000,
}

_ENGLISH_UNITS = {
    "two": 2,
    "three": 3,
    "four": 4,
    "five": 5,
    "six": 6,
    "seven": 7,
    "eight": 8,
    "nine": 9,
}
_ENGLISH = {
    **_ENGLISH_UNITS,
    "ten": 10,
    "eleven": 11,
    "twelve": 12,
    "thirteen": 13,
    "fourteen": 14,
    "fifteen": 15,
    "sixteen": 16,
    "seventeen": 17,
    "eighteen": 18,
    "nineteen": 19,
    "twenty": 20,
    "thirty": 30,
    "forty": 40,
    "fifty": 50,
    "sixty": 60,
    "seventy": 70,
    "eighty": 80,
    "ninety": 90,
    "hundred": 100,
    "thousand": 1_000,
    "million": 1_000_000,
}
_ENGLISH_TENS = frozenset(
    {"twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"}
)
_ENGLISH_AFTER_TEN = {**_ENGLISH_UNITS, "one": 1}
_ENGLISH_MULTIPLIERS = {
    "hundred": 100,
    "thousand": 1_000,
    "million": 1_000_000,
}


@dataclass(frozen=True)
class _Words:
    """How a language writes numbers.

    Attributes:
        values: Each word that is a number, with its value.
        tens: The tens a unit may follow.
        after_ten: The units that may follow a ten.
        joiner: The word between a ten and its unit ('treinta y dos'); '' for
            none.
        multipliers: What multiplies the number before it ('20 mil').
    """

    values: Mapping[str, int]
    tens: frozenset[str]
    after_ten: Mapping[str, int]
    joiner: str
    multipliers: Mapping[str, int]


_WORDS: dict[Language, _Words] = {
    "es": _Words(
        _SPANISH, _SPANISH_TENS, _SPANISH_AFTER_TEN, "y", _SPANISH_MULTIPLIERS
    ),
    "en": _Words(_ENGLISH, _ENGLISH_TENS, _ENGLISH_AFTER_TEN, "", _ENGLISH_MULTIPLIERS),
}


def numbers_in(text: str, language: Language) -> set[int]:
    """The numbers the text states, but 1.

    Hundreds and thousands are not added to what follows them: 'dos mil
    quinientos' is 2000 and 500.

    Args:
        language: The language of the text, which says what its words mean:
            'once' is 11 in Spanish and 'one time' in English.
    """
    words = _WORDS[language]
    tokens = _TOKEN.findall(fold(text))
    found: set[int] = set()
    i = 0
    while i < len(tokens):
        number, i = _number_at(tokens, i, words)
        if number is None:
            continue
        while i < len(tokens) and tokens[i] in words.multipliers:
            number *= words.multipliers[tokens[i]]
            i += 1
        found.add(number)
    found.discard(1)
    return found


def _number_at(tokens: list[str], i: int, words: _Words) -> tuple[int | None, int]:
    """The number that starts at i, None if there is none, and where it ends."""
    token = tokens[i]
    if token[0].isdecimal():
        value = int(re.sub(r"\D", "", token))
        return value * (1_000 if token.endswith("k") else 1), i + 1
    if token in words.tens:
        # 'treinta y dos', 'twenty-five' or 'twenty five'.
        unit_at = i + 1
        if words.joiner and tokens[unit_at : unit_at + 1] == [words.joiner]:
            unit_at += 1
        unit = tokens[unit_at] if unit_at < len(tokens) else ""
        if unit in words.after_ten:
            return words.values[token] + words.after_ten[unit], unit_at + 1
    return words.values.get(token), i + 1
