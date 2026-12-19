"""The technologies recognized in a text, by name.

The validator looks for them in a resume, and the match in a posting. One that
the vocabulary lacks is neither checked nor counted: the vocabulary only says
which words of a text are technologies. The user's own stacks are added by both
(with_names), so the shipped file only needs the ones they never used.
"""

import re
import tomllib
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cache
from importlib import resources
from typing import Any, Self

_FIELDS = frozenset({"names", "implies", "case_sensitive", "not_in"})


@dataclass(frozen=True)
class Technology:
    """One technology and the ways of writing it.

    Attributes:
        key: Its id in the vocabulary.
        names: Every way of writing it; the first is the one printed.
        implies: Keys of what it entails: FastAPI implies Python.
        case_sensitive: Its names are found only in their case, because they
            are also common words ('Go', 'Spring').
        not_in: Phrases, in any case, where a name is not the technology: 'C'
            in 'C-level'.
    """

    key: str
    names: tuple[str, ...]
    implies: tuple[str, ...] = ()
    case_sensitive: bool = False
    not_in: tuple[str, ...] = ()


class TechVocabulary:
    """A set of technologies, to find them in a text.

    Raises:
        ValueError: A technology has no name, a name belongs to two of them, or
            one implies a key that is not there.
    """

    def __init__(self, technologies: Iterable[Technology]) -> None:
        self._technologies = {tech.key: tech for tech in technologies}
        # Names are unique in any case: a match is looked up casefolded.
        self._owners: dict[str, str] = {}
        for tech in self._technologies.values():
            if not tech.names:
                raise ValueError(f"{tech.key} has no name")
            for name in tech.names:
                owner = self._owners.setdefault(name.casefold(), tech.key)
                if owner != tech.key:
                    raise ValueError(f"{name!r} names both {owner} and {tech.key}")
            for implied in tech.implies:
                if implied not in self._technologies:
                    raise ValueError(f"{tech.key} implies {implied}, which is missing")
        self._pattern = _pattern(self._technologies.values())

    @classmethod
    def parse(cls, toml: str) -> Self:
        """The vocabulary a TOML document writes, as tech_vocabulary.toml does.

        Raises:
            ValueError: The document is not a vocabulary.
        """
        technologies = []
        for key, fields in tomllib.loads(toml).items():
            unknown = set(fields) - _FIELDS
            if unknown:
                raise ValueError(f"{key} has unknown fields: {sorted(unknown)}")
            technologies.append(_technology(key, fields))
        return cls(technologies)

    def find(self, text: str) -> set[str]:
        """The keys of the technologies the text names."""
        return set(self.mentioned(text))

    def mentioned(self, text: str) -> list[str]:
        """The same keys, in the order the text first names them."""
        owners = (self._owners.get(m.casefold()) for m in self._pattern.findall(text))
        # A phrase of not_in has no owner.
        return list(dict.fromkeys(owner for owner in owners if owner is not None))

    def named_by(self, entry: str) -> set[str]:
        """The technologies a stack entry or a skill names.

        What find() sees in it or, if the whole entry is the name of a
        technology, that one in any case: a stack that says 'rails' declares
        Rails, although a text needs 'Rails' to name it.
        """
        owner = self._owners.get(entry.strip().casefold())
        return self.find(entry) | ({owner} if owner else set())

    def implied(self, keys: Iterable[str]) -> set[str]:
        """The keys given and everything they imply, down the chain."""
        found: set[str] = set()
        pending = list(keys)
        while pending:
            key = pending.pop()
            if key not in found:
                found.add(key)
                pending.extend(self._technologies[key].implies)
        return found

    def declared(self, entries: Iterable[str]) -> set[str]:
        """The technologies these entries of the facts name, and all they imply."""
        named: set[str] = set()
        for entry in entries:
            named |= self.named_by(entry)
        return self.implied(named)

    def keys(self) -> list[str]:
        """The key of every technology."""
        return list(self._technologies)

    def name(self, key: str) -> str:
        """How the technology is printed."""
        return self._technologies[key].names[0]

    def names(self, key: str) -> tuple[str, ...]:
        """Every way of writing the technology."""
        return self._technologies[key].names

    def with_names(self, names: Iterable[str]) -> "TechVocabulary":
        """A copy that also recognizes each name in which it finds nothing.

        For the user's stacks: what they wrote there is a technology, also when
        this vocabulary does not know it ('Odoo'). Keys of added names start
        with 'stack:'.
        """
        added: dict[str, Technology] = {}
        for name in names:
            name = name.strip()
            key = f"stack:{name.casefold()}"
            if name and key not in added and not self.named_by(name):
                added[key] = Technology(key, (name,))
        if not added:
            return self
        return TechVocabulary([*self._technologies.values(), *added.values()])


@cache
def default_vocabulary() -> TechVocabulary:
    """The vocabulary in tech_vocabulary.toml, read once.

    The file ships inside the package, next to this module: it is part of the
    code, versioned and tested with it, and not a setting.
    """
    toml = resources.files("jobradar.domain").joinpath("tech_vocabulary.toml")
    return TechVocabulary.parse(toml.read_text(encoding="utf-8"))


def _technology(key: str, fields: dict[str, Any]) -> Technology:
    return Technology(
        key=key,
        names=tuple(fields.get("names", ())),
        implies=tuple(fields.get("implies", ())),
        case_sensitive=bool(fields.get("case_sensitive", False)),
        not_in=tuple(fields.get("not_in", ())),
    )


def _pattern(technologies: Iterable[Technology]) -> re.Pattern[str]:
    """One expression that finds any name, or phrase of not_in, as a whole word.

    The longest names go first, so 'React Native' is found before 'React',
    and 'ASP.NET' before '.NET'. A name is not found inside a longer word, nor
    next to the symbols names are made of: 'C' is not in 'C#' nor in 'C++',
    'JS' is not in 'Node.js'. A phrase is longer than the name it has inside, so
    it is found instead of it.
    """
    technologies = list(technologies)
    names = sorted(
        [
            *((name, t.case_sensitive) for t in technologies for name in t.names),
            *((phrase, False) for t in technologies for phrase in t.not_in),
        ],
        key=lambda pair: len(pair[0]),
        reverse=True,
    )
    alternatives = "|".join(
        re.escape(name) if case_sensitive else f"(?i:{re.escape(name)})"
        for name, case_sensitive in names
    )
    return re.compile(rf"(?<![\w#+.&])(?:{alternatives})(?![\w#+&])")
