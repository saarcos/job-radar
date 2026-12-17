"""The numbers a text states, written as digits or as words.

The validator compares them between a text and the one it was adapted from,
which may be in the other language: 'dos años' and '2 years' state the same 2.
"""

import re
import unicodedata
from collections.abc import Mapping
from dataclasses import dataclass

from jobradar.domain.language import Language

# Digits not stuck to a letter: S3, EC2, K8s and B2B are names. Separators
# inside are dropped, so 1,200, 1.200 and 1200 are the same; a decimal comes
# out as digits only (3.5 is 35), which still matches itself in the other
# language.
_DIGITS = re.compile(r"(?<!\w)\d+(?:[.,]\d+)*")
_WORD = re.compile(r"[^\W\d_]+")

# Written without accents: words are compared that way. One is left out, here
# and as digits: 'un sistema', 'one of', 'a team' are no quantity. It is
# counted only after a ten, as in 'treinta y uno'.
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
}
_SPANISH_TENS = frozenset(
    {"treinta", "cuarenta", "cincuenta", "sesenta", "setenta", "ochenta", "noventa"}
)
_SPANISH_AFTER_TEN = {**_SPANISH_UNITS, "un": 1, "uno": 1, "una": 1}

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
}
_ENGLISH_TENS = frozenset(
    {"twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"}
)
_ENGLISH_AFTER_TEN = {**_ENGLISH_UNITS, "one": 1}


@dataclass(frozen=True)
class _Words:
    """How a language writes numbers.

    Attributes:
        values: Each word that is a number, with its value.
        tens: The tens a unit may follow.
        after_ten: The units that may follow a ten.
        joiner: The word between a ten and its unit ('treinta y dos'); '' for
            none.
    """

    values: Mapping[str, int]
    tens: frozenset[str]
    after_ten: Mapping[str, int]
    joiner: str


_WORDS: dict[Language, _Words] = {
    "es": _Words(_SPANISH, _SPANISH_TENS, _SPANISH_AFTER_TEN, "y"),
    "en": _Words(_ENGLISH, _ENGLISH_TENS, _ENGLISH_AFTER_TEN, ""),
}


def numbers_in(text: str, language: Language) -> set[int]:
    """The numbers the text states, but 1.

    Args:
        language: The language of the text, which says what its words mean:
            'once' is 11 in Spanish and 'one time' in English.
    """
    found = {int(re.sub(r"[.,]", "", digits)) for digits in _DIGITS.findall(text)}
    found |= _words(text, _WORDS[language])
    found.discard(1)
    return found


def _words(text: str, numbers: _Words) -> set[int]:
    words = _WORD.findall(_without_accents(text.casefold()))
    found: set[int] = set()
    i = 0
    while i < len(words):
        word = words[i]
        if word in numbers.tens:
            # 'treinta y dos', 'twenty-five' or 'twenty five'.
            unit_at = i + 1
            if numbers.joiner and words[unit_at : unit_at + 1] == [numbers.joiner]:
                unit_at += 1
            unit = words[unit_at] if unit_at < len(words) else ""
            if unit in numbers.after_ten:
                found.add(numbers.values[word] + numbers.after_ten[unit])
                i = unit_at + 1
                continue
        if word in numbers.values:
            found.add(numbers.values[word])
        i += 1
    return found


def _without_accents(text: str) -> str:
    decomposed = unicodedata.normalize("NFD", text)
    return "".join(char for char in decomposed if not unicodedata.combining(char))
