"""The sentences of a description, as a person would quote them."""

import re
from collections.abc import Iterable, Iterator

_MARKS = re.compile(r"[*_\\]+")
# Not after a capital: 'the U.S. Government' is one sentence.
_END = re.compile(r"(?<=[a-z0-9)][.!?])\s+(?=[A-Z0-9¿¡])")


def lower(text: str) -> str:
    """The text in lower case and as long as it was: a place in one is the same in
    the other."""
    # The only letter that grows.
    return text.replace("İ", "I").lower()


def lines_with(text: str, lowered: str, hints: Iterable[str]) -> Iterator[str]:
    """The lines of a text that have one of these words, in order.

    Goes from one word to the next instead of line by line: most lines have none.

    Args:
        lowered: The same text, as lower() gives it.
        hints: In lower case.
    """
    found: dict[int, int] = {}
    for hint in hints:
        at = lowered.find(hint)
        while at != -1:
            end = lowered.find("\n", at)
            end = len(text) if end == -1 else end
            found[lowered.rfind("\n", 0, at) + 1] = end
            at = lowered.find(hint, end)
    for start, end in sorted(found.items()):
        yield text[start:end]


def sentences_of(line: str) -> list[str]:
    """The sentences of one line of Markdown, without its marks."""
    return _END.split(_MARKS.sub("", line).strip(" -#•"))
