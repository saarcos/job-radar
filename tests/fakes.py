from collections.abc import Sequence

from jobradar.domain.entities import JobData, RawJob


class FakeSource:
    """A JobSource that lists the postings it was given, or fails.

    Each posting comes with the external id the source would give it. Build a
    new FakeSource for each sync to change what the source lists.
    """

    def __init__(
        self,
        slug: str,
        postings: Sequence[tuple[str, JobData]] = (),
        error: Exception | None = None,
    ) -> None:
        self.slug = slug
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
