"""The sentences of a description, as a person would quote them."""

import re

_MARKS = re.compile(r"[*_\\]+")
# Not after a capital: 'the U.S. Government' is one sentence.
_END = re.compile(r"(?<=[a-z0-9)][.!?])\s+(?=[A-Z0-9¿¡])")


def sentences_of(line: str) -> list[str]:
    """The sentences of one line of Markdown, without its marks."""
    return _END.split(_MARKS.sub("", line).strip(" -#•"))
