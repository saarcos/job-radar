from dataclasses import dataclass
from typing import Literal, Protocol

from pydantic import BaseModel

# The providers with an adapter.
LLMProvider = Literal["anthropic", "openai"]


class LLMError(Exception):
    """No answer could be had from the model.

    A missing or refused key, a refusal, an answer cut short, or an API that
    fails. The message is for the user: it says what happened.
    """


@dataclass(frozen=True)
class LLMResult[T: BaseModel]:
    """What a model answered.

    Attributes:
        value: The answer, validated against the schema asked for.
        model: The model that wrote it, as the API names it.
        tokens_in: Tokens read, as billed.
        tokens_out: Tokens written, reasoning included.
    """

    value: T
    model: str
    tokens_in: int
    tokens_out: int


class LLMClient(Protocol):
    """A language model that answers in a given structure."""

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        """Ask once and get back an instance of schema.

        Args:
            system: The instructions.
            user: What to apply them to.
            schema: The structure of the answer. Every field required, so that
                every provider accepts it.
            max_tokens: The most the model may write. Its reasoning counts too,
                so it is well above what the answer alone takes.

        Raises:
            LLMError: There is no answer that fits the schema.
        """
        ...
