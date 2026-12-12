"""What the API receives and returns."""

from datetime import datetime
from typing import Literal, Self

from pydantic import BaseModel, ConfigDict

from jobradar.application.job_detail import Job
from jobradar.application.list_jobs import JobPage
from jobradar.domain.entities import Status
from jobradar.domain.language import Language


# What the list and the detail both copy from the stored posting.
class _PostingOut(BaseModel):
    # Reads the attributes of a JobPostingRow instead of the keys of a dict.
    model_config = ConfigDict(from_attributes=True)

    id: int
    company: str
    title: str
    url: str
    region_hint: str | None
    salary_raw: str | None
    remote_modality: str | None
    seniority_hint: str | None
    applications_count: int | None
    language: Language | None
    posted_at: datetime | None
    expires_at: datetime | None
    status: Status
    first_seen_at: datetime
    last_seen_at: datetime


class JobSummaryOut(_PostingOut):
    """A posting in the list: everything but its description, several KB each."""

    sources: list[str]

    @classmethod
    def of(cls, job: Job) -> Self:
        posting = _PostingOut.model_validate(job.posting)
        return cls(**dict(posting), sources=_sources(job))


class JobPageOut(BaseModel):
    items: list[JobSummaryOut]
    total: int
    page: int
    size: int

    @classmethod
    def of(cls, jobs: JobPage, page: int, size: int) -> Self:
        items = [JobSummaryOut.of(job) for job in jobs.jobs]
        return cls(items=items, total=jobs.total, page=page, size=size)


class SightingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    source: str
    url: str
    expires_at: datetime | None
    last_seen_at: datetime


class _PostingDetailOut(_PostingOut):
    description_md: str | None
    is_open: bool
    closed_at: datetime | None


class JobDetailOut(_PostingDetailOut):
    """One posting whole, with a link to it at each source."""

    sources: list[str]
    sightings: list[SightingOut]

    @classmethod
    def of(cls, job: Job) -> Self:
        posting = _PostingDetailOut.model_validate(job.posting)
        sightings = [SightingOut.model_validate(s) for s in job.sightings]
        return cls(**dict(posting), sources=_sources(job), sightings=sightings)


class JobStatusIn(BaseModel):
    """What the user did with a posting. 'new' is not here: only a sync sets it."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["seen", "dismissed"]


class SyncRunOut(BaseModel):
    """One attempt to fetch one source."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    source: str
    status: Literal["running", "ok", "failed"]
    started_at: datetime
    finished_at: datetime | None
    postings_seen: int
    error: str | None


# Once each, in the order of the sightings: best source first.
def _sources(job: Job) -> list[str]:
    return list(dict.fromkeys(sighting.source for sighting in job.sightings))
