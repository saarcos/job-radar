"""Which technologies a posting names, and which of them the facts do.

Deterministic, with no model, and by the same rule as the validator: a resume
may say what this calls on file. It counts named technologies only, not
concepts, years nor spoken languages, and does not tell what is required from
what is a plus.
"""

from dataclasses import dataclass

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


def match(
    company: str, text: str, facts: FactsBundle, vocabulary: TechVocabulary
) -> Match | None:
    """The technologies of a posting, told apart by the facts.

    Args:
        company: Whose posting it is. A technology that its name names is left
            out: GitLab does not ask for GitLab.
        text: What the posting says, title included.
        facts: The user's facts.
        vocabulary: The technologies to recognize. The stacks of the facts are
            added to it.

    Returns:
        None if there is nothing to compare: the posting names no technology,
        or there are no facts.
    """
    texts = texts_of(facts)
    if not texts:
        return None
    vocabulary = vocabulary.with_names(stacks(facts))
    own = vocabulary.find(company)
    asked = [key for key in vocabulary.mentioned(text) if key not in own]
    if not asked:
        return None
    declared = vocabulary.declared(texts)
    return Match(
        on_file=tuple(vocabulary.name(key) for key in asked if key in declared),
        not_on_file=tuple(vocabulary.name(key) for key in asked if key not in declared),
    )
