from dataclasses import dataclass
from decimal import Decimal
from typing import Literal, Protocol

from pydantic import BaseModel

# The providers with an adapter.
LLMProvider = Literal["anthropic", "openai", "ollama"]

# What a model is asked for: to adapt a resume to a posting, to read the user's
# first one, to summarize a posting, or to write again only why the user wants
# the job.
LLMTask = Literal["resume", "import", "summary", "interest"]


@dataclass(frozen=True)
class LLMUsage:
    """What one attempt of a model read, wrote and cost.

    Attributes:
        model: The model, as the API names it.
        tokens_in: Tokens read, as billed.
        tokens_out: Tokens written, reasoning included.
        cost_usd: What it cost at list price; None if the model has no known
            price, and 0 if it runs on the user's computer.
        prices_version: Which prices that was; None without a price.
    """

    model: str
    tokens_in: int
    tokens_out: int
    cost_usd: Decimal | None
    prices_version: str | None


class LLMError(Exception):
    """No answer could be had from the model.

    A missing or refused key, a refusal, an answer cut short, or an API that
    fails. The message is for the user: it says what happened.

    Attributes:
        usage: The attempts the API reported, which are billed although no
            answer came of them; empty if nothing answered.
        code: 'refused_key' if the key was refused, which the screen tells
            apart; None for the rest.
    """

    def __init__(
        self,
        message: str,
        usage: tuple[LLMUsage, ...] = (),
        *,
        code: str | None = None,
    ) -> None:
        super().__init__(message)
        self.usage = usage
        self.code = code


@dataclass(frozen=True)
class LLMResult[T: BaseModel]:
    """What a model answered.

    Attributes:
        value: The answer, validated against the schema asked for.
        model: The model that wrote it, as the API names it.
        usage: Every attempt it took, in order: more than one if a model
            declined and another answered.
    """

    value: T
    model: str
    usage: tuple[LLMUsage, ...]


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
