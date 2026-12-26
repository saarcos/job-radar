"""A posting cut down to what tells whether to discard it."""

import hashlib

from pydantic import BaseModel, field_validator

# The most requirements the screen shows.
_MOST = 5


# No field has a default: see LLMClient.complete_structured.
class PostingSummary(BaseModel):
    """What a model read in a posting. A line is "" if the posting does not say.

    There is a line for each kind of condition, and not a list of them: from a
    list, a small model left out the ones said in passing, and filled it with
    benefits and duties.
    """

    work: str
    requirements: list[str]
    # Asked for so that it does not end up in another line, and not shown: the
    # app reads the place by itself, in domain/places.py.
    place: str
    contract: str
    hours: str
    on_call: str
    in_person: str
    clearance: str
    language: str

    @property
    def conditions(self) -> list[str]:
        """The terms that could make someone turn the job down."""
        lines = [
            self.contract,
            self.hours,
            self.on_call,
            self.in_person,
            self.clearance,
            self.language,
        ]
        return [line.strip() for line in lines if line.strip()]

    @field_validator("work")
    @classmethod
    def _says_something(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("a summary says what the work is")
        return value

    # Cut and not refused: a sixth line is no reason to pay for another answer.
    @field_validator("requirements")
    @classmethod
    def _the_first_ones(cls, value: list[str]) -> list[str]:
        return [line.strip() for line in value if line.strip()][:_MOST]


def text_digest(text: str) -> str:
    """The SHA-256 of a description, to know later if a summary is of that text."""
    return hashlib.sha256(text.encode()).hexdigest()
