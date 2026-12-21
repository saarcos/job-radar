"""The roles a search offers as packages of words, and which a text names.

A package saves the user from remembering every spelling: the filter reads
'backend' and 'back-end' as two words. Choosing one stores its words in the
profile like any other, so nothing but the screen knows that it was a package.
"""

import tomllib
from collections.abc import Iterable
from dataclasses import dataclass
from functools import cache
from importlib import resources

from jobradar.domain.normalize import fold
from jobradar.domain.prefilter import first_mention

_FIELDS = frozenset({"name", "words"})


@dataclass(frozen=True)
class Role:
    """A kind of job, by the words that postings use for it.

    Attributes:
        name: What the screen calls it ('Backend').
        words: Every spelling, in English and in Spanish.
    """

    name: str
    words: tuple[str, ...]


def parse_roles(toml: str) -> tuple[Role, ...]:
    """The roles a TOML document lists, as role_words.toml does, in its order.

    Raises:
        ValueError: The document is not a list of roles: one has no name, no
            words or another field, or a word is in two of them.
    """
    roles = []
    owners: dict[str, str] = {}
    for fields in tomllib.loads(toml).get("role", []):
        unknown = set(fields) - _FIELDS
        if unknown:
            raise ValueError(f"a role has unknown fields: {sorted(unknown)}")
        name, words = fields.get("name"), tuple(fields.get("words", ()))
        if not name or not words:
            raise ValueError(f"every role needs a name and words: {fields}")
        for word in words:
            owner = owners.setdefault(fold(word), name)
            if owner != name:
                raise ValueError(f"{word!r} is in both {owner} and {name}")
        roles.append(Role(name, words))
    return tuple(roles)


@cache
def default_roles() -> tuple[Role, ...]:
    """The roles in role_words.toml, read once.

    The file ships inside the package, as tech_vocabulary.toml does: it is
    part of the code, and not a setting.
    """
    toml = resources.files("jobradar.domain").joinpath("role_words.toml")
    return parse_roles(toml.read_text(encoding="utf-8"))


def roles_named(texts: Iterable[str], roles: Iterable[Role]) -> list[str]:
    """The names of the roles that any of the texts mentions, in their order.

    As the filter reads a posting: whole words, ignoring case and accents.
    """
    texts = list(texts)
    return [
        role.name
        for role in roles
        if any(first_mention(text, role.words) is not None for text in texts)
    ]
