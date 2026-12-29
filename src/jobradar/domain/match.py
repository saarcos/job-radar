"""Which technologies a posting names, and which of them the facts do.

Deterministic, with no model, and by the same rule as the validator: a resume
may say what this calls on file. It counts named technologies only, not
concepts, years nor spoken languages, and does not tell what is required from
what is a plus.
"""

from dataclasses import dataclass
from functools import lru_cache

from jobradar.domain.facts import FactsBundle, stacks, texts_of
from jobradar.domain.tech_vocabulary import TechVocabulary


@dataclass(frozen=True)
class Match:
    """The technologies a posting names, in the order it names them.

    Attributes:
        on_file: Those that the facts name too, or that something in them
            implies: FastAPI in a stack is also Python.
        not_on_file: The rest.
    """

    on_file: tuple[str, ...]
    not_on_file: tuple[str, ...]


class TechOnFile:
    """The technologies in the facts, to compare many postings with them."""

    def __init__(self, facts: FactsBundle, vocabulary: TechVocabulary) -> None:
        """Read the facts once.

        Args:
            facts: The user's facts.
            vocabulary: The technologies to recognize. The stacks of the facts are
                added to it.
        """
        self._texts = texts_of(facts)
        self._vocabulary = _with_stacks(vocabulary, tuple(stacks(facts)))
        self._declared = self._vocabulary.declared(self._texts)

    @property
    def any(self) -> bool:
        """Whether the facts name one at all."""
        return bool(self._declared)

    def match(self, company: str, text: str) -> Match | None:
        """The technologies of a posting, told apart by the facts.

        Args:
            company: Whose posting it is. A technology that its name names is left
                out: GitLab does not ask for GitLab.
            text: What the posting says, title included.

        Returns:
            None if there is nothing to compare: the posting names no technology,
            or there are no facts.
        """
        if not self._texts:
            return None
        own = self._vocabulary.find(company)
        named = _mentioned(self._vocabulary, text)
        asked = [key for key in named if key not in own]
        if not asked:
            return None
        name, declared = self._vocabulary.name, self._declared
        return Match(
            on_file=tuple(name(key) for key in asked if key in declared),
            not_on_file=tuple(name(key) for key in asked if key not in declared),
        )


# The same vocabulary for the same stacks, or nothing would be found in the cache
# below, which goes by it.
@lru_cache(maxsize=4)
def _with_stacks(vocabulary: TechVocabulary, names: tuple[str, ...]) -> TechVocabulary:
    return vocabulary.with_names(names)


# Kept in memory by the text, as domain.years does: the list reads them all.
@lru_cache(maxsize=8192)
def _mentioned(vocabulary: TechVocabulary, text: str) -> tuple[str, ...]:
    return tuple(vocabulary.mentioned(text))
