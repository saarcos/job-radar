"""The words a search offers, so that the user need not remember them.

They come from the stored resume, and the roles from role_words.toml. Nothing
is stored here: the screen shows them, and the profile stores the ones chosen.
"""

from collections.abc import Iterable, Iterator
from dataclasses import dataclass

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.domain.facts import FactsBundle, stacks
from jobradar.domain.normalize import fold
from jobradar.domain.role_words import Role, default_roles, roles_named
from jobradar.domain.tech_vocabulary import TechVocabulary, default_vocabulary

# A longer title is a phrase that almost no posting says whole.
MAX_TITLE_WORDS = 5
# Shorter names are in too many texts once case is ignored: 'C', 'R'.
_MIN_LETTERS = 3


@dataclass(frozen=True)
class RoleWords:
    """A role, as a package of words to look for.

    Attributes:
        name: What the screen calls it.
        marked: Whether the resume names it, so it comes chosen.
        words: Every spelling it adds.
    """

    name: str
    marked: bool
    words: list[str]


@dataclass(frozen=True)
class WordSuggestions:
    """What a search offers to look for. A word is in one group only.

    Attributes:
        titles: The headline and each job's position, in the resume's order.
        roles: Every role, in the order of role_words.toml.
        technologies: Those of the skills and then of the stacks, each by the
            name the filter can find it by.
    """

    titles: list[str]
    roles: list[RoleWords]
    technologies: list[str]


def suggest_words(session: Session) -> WordSuggestions:
    """The words to offer the user, from what is stored."""
    return suggestions_for(load_facts(session), default_roles(), default_vocabulary())


def suggestions_for(
    facts: FactsBundle, roles: Iterable[Role], vocabulary: TechVocabulary
) -> WordSuggestions:
    """The words to offer for these facts. Pure: the facts may be empty.

    The roles marked are those of the headline and of the first job: what the
    user is now. An older job may be what they no longer want.
    """
    roles = list(roles)
    headline = [facts.profile.headline] if facts.profile else []
    positions = [job.role for job in facts.experiences]
    marked = set(roles_named([*headline, *positions[:1]], roles))

    offered = _Offered(word for role in roles for word in role.words)
    titles = [
        title
        for title in [*headline, *positions]
        if len(title.split()) <= MAX_TITLE_WORDS and offered.add(title)
    ]
    technologies = [
        name for name in _technologies(facts, vocabulary) if offered.add(name)
    ]
    return WordSuggestions(
        titles=titles,
        roles=[RoleWords(r.name, r.name in marked, list(r.words)) for r in roles],
        technologies=technologies,
    )


class _Offered:
    """The words offered so far, as the filter compares them."""

    def __init__(self, words: Iterable[str]) -> None:
        self._seen = {fold(word).strip() for word in words}

    def add(self, word: str) -> bool:
        """Whether the word is new, which also makes it offered."""
        key = fold(word).strip()
        if not key or key in self._seen:
            return False
        self._seen.add(key)
        return True


def _technologies(facts: FactsBundle, vocabulary: TechVocabulary) -> Iterator[str]:
    # A skill the vocabulary does not know may be anything ('Teamwork'); what
    # a stack lists is a technology, as with_names() takes it.
    for skill in facts.skills:
        yield from _names(vocabulary.named_by(skill.name), vocabulary)
    for entry in stacks(facts):
        keys = vocabulary.named_by(entry)
        yield from _names(keys, vocabulary) if keys else [entry.strip()]


def _names(keys: set[str], vocabulary: TechVocabulary) -> list[str]:
    names = (_filter_name(key, vocabulary) for key in sorted(keys))
    return [name for name in names if name is not None]


def _filter_name(key: str, vocabulary: TechVocabulary) -> str | None:
    """The name to look for a technology by, with case ignored.

    The printed one, unless the vocabulary needs its case to tell it from a
    common word ('Go'): then its longest name ('Golang'), if it is not too
    short to say anything.
    """
    printed = vocabulary.name(key)
    if key in vocabulary.find(printed.casefold()):
        return printed
    longest = max(vocabulary.names(key), key=len)
    return longest if len(longest) >= _MIN_LETTERS else None
