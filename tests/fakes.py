from collections.abc import Sequence
from threading import Event
from typing import Any

from pydantic import BaseModel

from jobradar.domain.entities import JobData, RawJob
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage


class FakeSource:
    """A JobSource that lists the postings it was given, or fails.

    Each posting comes with the external id the source would give it, and its
    link has to be on https://<slug>.example. Build a new FakeSource for each
    sync to change what the source lists.
    """

    def __init__(
        self,
        slug: str,
        postings: Sequence[tuple[str, JobData]] = (),
        error: Exception | None = None,
    ) -> None:
        self.slug = slug
        self.site = f"https://{slug}.example/"
        self._postings = list(postings)
        self._error = error

    def fetch(self) -> list[RawJob]:
        if self._error is not None:
            raise self._error
        return [
            # The index lets to_job find the posting even when two of them
            # share an external id, as a source paging a shifting list can do.
            RawJob(external_id=external_id, url=job.url, payload={"index": index})
            for index, (external_id, job) in enumerate(self._postings)
        ]

    def to_job(self, raw: RawJob) -> JobData:
        return self._postings[raw.payload["index"]][1]


class FakeLLMClient:
    """An LLMClient that answers what it was given, or fails.

    Attributes:
        calls: The system, user and schema of each call, in order.
    """

    def __init__(
        self, answer: BaseModel | None = None, error: LLMError | None = None
    ) -> None:
        self.calls: list[tuple[str, str, type[BaseModel]]] = []
        self._answer = answer
        self._error = error

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        self.calls.append((system, user, schema))
        if self._error is not None:
            raise self._error
        # A test that gives an answer of another shape is wrong, not the model.
        assert isinstance(self._answer, schema), f"no {schema.__name__} to answer"
        return LLMResult(self._answer, "fake", (LLMUsage("fake", 0, 0, None, None),))


class BlockedLLMClient(FakeLLMClient):
    """A model whose first answer waits until the test lets it.

    Attributes:
        asked: Set once the model has been asked.
        may_answer: The test sets it to let the first answer go.
    """

    def __init__(self, answer: BaseModel) -> None:
        super().__init__(answer)
        self.asked = Event()
        self.may_answer = Event()

    def complete_structured(self, **request: Any):
        if not self.asked.is_set():
            self.asked.set()
            assert self.may_answer.wait(timeout=10)
        return super().complete_structured(**request)
