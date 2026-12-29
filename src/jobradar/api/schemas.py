"""What the API receives and returns.

The facts are only received here: routers/facts.py returns the domain's own
classes.
"""

from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal, Self

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from jobradar.application.generate_resume import GeneratedResume
from jobradar.application.job_detail import Job, JobDetail
from jobradar.application.list_jobs import JobPage
from jobradar.application.resumes import ResumeVersion
from jobradar.config import ModelChoice
from jobradar.domain.adaptation import AdaptedResume
from jobradar.domain.entities import ApplicationStatus, Seniority, Status
from jobradar.domain.facts import FactsBundle
from jobradar.domain.language import Language
from jobradar.domain.match import Match
from jobradar.domain.places import PlaceMark, Verdict
from jobradar.domain.region import Region
from jobradar.domain.validation import Issue, ValidationReport
from jobradar.domain.years import YearsAsked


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


class PlaceOut(BaseModel):
    """Whether a posting seems to take the user's country.

    `open` takes it, `no` hires only elsewhere, and `check` names other places
    without saying that it hires only there.
    """

    model_config = ConfigDict(from_attributes=True)

    verdict: Verdict
    # Those it names next to its headquarters.
    places: list[str]


class JobSummaryOut(_PostingOut):
    """A posting in the list: everything but its description, several KB each."""

    sources: list[str]
    # None if it says nothing, or if the profile has no country.
    place: PlaceOut | None
    # The most years of experience it asks for; None if it gives no figure.
    years: int | None

    @classmethod
    def of(cls, job: Job) -> Self:
        posting = _PostingOut.model_validate(job.posting)
        place = None if job.place is None else PlaceOut.model_validate(job.place)
        years = None if job.years is None else job.years.most
        return cls(**dict(posting), sources=_sources(job), place=place, years=years)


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


class StatusChangeOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    status: ApplicationStatus
    changed_at: datetime


# What the list and the detail both say of an application.
class _ApplicationOut(BaseModel):
    # Reads the attributes of an ApplicationRow instead of the keys of a dict.
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_posting_id: int
    # The resume sent; None if none was recorded.
    resume_version_id: int | None
    status: ApplicationStatus
    applied_at: datetime


class ApplicationSummaryOut(_ApplicationOut):
    """An application in the list, with what identifies its posting."""

    title: str
    company: str
    # Whether some source still lists the posting.
    is_open: bool


class ApplicationOut(_ApplicationOut):
    """The user's application to a posting, whole."""

    notes: str | None
    # Every status it has had, the oldest first.
    history: list[StatusChangeOut]


class _PostingDetailOut(_PostingOut):
    description_md: str | None
    is_open: bool
    closed_at: datetime | None


class PostingSummaryOut(BaseModel):
    """What a model read in a posting."""

    model_config = ConfigDict(from_attributes=True)

    work: str
    # What it asks for, up to five and the hardest to meet first, and the terms
    # that could make someone turn it down. Either may be empty.
    requirements: list[str]
    conditions: list[str]
    # The one that wrote it, which may not be the one that is set up now.
    model: str


class JobDetailOut(_PostingDetailOut):
    """One posting whole, with a link to it at each source."""

    sources: list[str]
    sightings: list[SightingOut]
    # With the sentence it is based on. None as in the list.
    place: PlaceMark | None
    # With every sentence that gives a figure.
    years: YearsAsked | None
    # None if the user has not applied.
    application: ApplicationOut | None
    # None if it names no technology, or if there are no facts.
    match: Match | None
    # None if a call has no known price.
    spent_usd: Decimal | None
    # None if there is none of the text it has now.
    summary: PostingSummaryOut | None

    @classmethod
    def of(cls, job: JobDetail) -> Self:
        posting = _PostingDetailOut.model_validate(job.posting)
        sightings = [SightingOut.model_validate(s) for s in job.sightings]
        application = (
            None
            if job.application is None
            else ApplicationOut.model_validate(job.application)
        )
        summary = (
            None
            if job.summary is None
            else PostingSummaryOut.model_validate(job.summary)
        )
        return cls(
            **dict(posting),
            sources=_sources(job),
            sightings=sightings,
            place=job.place,
            years=job.years,
            application=application,
            match=job.match,
            spent_usd=job.spent_usd,
            summary=summary,
        )


class JobStatusIn(BaseModel):
    """What the user did with a posting. 'new' is not here: only a sync sets it."""

    model_config = ConfigDict(extra="forbid")

    status: Literal["seen", "dismissed"]


# The most a real posting takes, and room to spare. What goes over it is not a
# posting: the extension read something else.
_Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=300)
]


class LinkedInPostingIn(BaseModel):
    """A posting as the browser extension reads it on LinkedIn."""

    model_config = ConfigDict(extra="forbid")

    # The link is made from it. [0-9] and not \d, which takes digits of any script.
    job_id: Annotated[str, StringConstraints(pattern=r"^[0-9]{1,20}$")]
    title: _Name
    company: _Name
    location: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=300)] | None
    ) = None
    workplace_type: (
        Annotated[str, StringConstraints(strip_whitespace=True, max_length=50)] | None
    ) = None
    description_html: Annotated[
        str, StringConstraints(min_length=1, max_length=200_000)
    ]


class HandpickedOut(BaseModel):
    """Where a posting sent by hand is, and whether it was not stored before."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    new: bool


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


Word = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class SearchFiltersIn(BaseModel):
    """What a search profile shows: a field left out takes its neutral value.

    Strict on purpose. A wrong value here raises nothing when postings are
    filtered; it just hides or shows the wrong ones. The country is the
    exception: any two capital letters pass, and 'UK' is no country's code.
    """

    # A misspelled field would otherwise be dropped, and its rule left off.
    model_config = ConfigDict(extra="forbid")

    include_keywords: list[Word] = []
    exclude_keywords: list[Word] = []
    exclude_seniority: list[Word] = []
    seniority_levels: list[Seniority] = []
    languages: list[Language] | None = None
    max_age_days: Annotated[int, Field(ge=1, le=3650)] = 60
    source_slugs: list[str] | None = None
    country: Annotated[str, StringConstraints(pattern="^[A-Z]{2}$")] | None = None
    regions: list[Region] = []
    beginner_keywords: list[Word] = []
    min_tech_match: Annotated[int, Field(ge=1, le=100)] | None = None

    @field_validator("regions")
    @classmethod
    def _where_a_user_can_be(cls, regions: list[Region]) -> list[Region]:
        if "worldwide" in regions:
            raise ValueError("a user is not in 'worldwide': leave regions empty")
        return regions


class SearchProfileIn(SearchFiltersIn):
    """A whole search profile: its filters, and what it is called."""

    name: Word
    is_default: bool = False


class SourceOut(BaseModel):
    """A job board postings come from."""

    model_config = ConfigDict(from_attributes=True)

    # What a search profile calls it.
    slug: str
    name: str


class SearchProfileOut(BaseModel):
    """A stored profile. Nothing is checked: it shows whatever is stored."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    include_keywords: list[str]
    exclude_keywords: list[str]
    exclude_seniority: list[str]
    seniority_levels: list[str]
    languages: list[str] | None
    max_age_days: int
    source_slugs: list[str] | None
    country: str | None
    regions: list[str]
    beginner_keywords: list[str]
    min_tech_match: int | None
    is_default: bool


class ResumeIn(BaseModel):
    """What resume to get for a posting."""

    model_config = ConfigDict(extra="forbid")

    # None for the posting's language, or else the language of the facts.
    language: Language | None = None
    # Ask the model again although there is a resume in that language.
    regenerate: bool = False
    # What the candidate wants changed in the latest version in that language.
    note: Word | None = None

    @model_validator(mode="after")
    def _note_when_regenerating(self) -> Self:
        if self.note is not None and not self.regenerate:
            raise ValueError("a note is only sent when regenerating")
        return self


class InterestIn(BaseModel):
    """What to write again why the user wants the job from."""

    model_config = ConfigDict(extra="forbid")

    # Their own reason, in their words.
    reason: Word | None = None


class ValidationOut(BaseModel):
    """What the validator found in a resume, in the order of the resume."""

    # Nothing blocking: the resume says only what the facts say.
    ok: bool
    issues: list[Issue]

    @classmethod
    def of(cls, report: ValidationReport) -> Self:
        return cls(ok=report.ok, issues=list(report.issues))


class ResumeVersionOut(BaseModel):
    """A version of the resume for a posting; its PDF is downloaded apart."""

    # Reads the attributes of a ResumeVersionRow instead of the keys of a dict.
    model_config = ConfigDict(from_attributes=True)

    id: int
    job_posting_id: int
    language: Language
    model: str | None
    prompt_version: str | None
    created_at: datetime
    edited_at: datetime | None


class ResumeOut(ResumeVersionOut):
    """The version asked for a posting, and whether a model wrote it just now."""

    generated: bool
    # None for a version from before resumes were validated.
    validation: ValidationOut | None

    @classmethod
    def of(cls, resume: GeneratedResume) -> Self:
        version = ResumeVersionOut.model_validate(resume.version)
        return cls(
            **dict(version),
            generated=resume.generated,
            validation=_validation(resume.validation),
        )


class ResumeVersionDetailOut(ResumeVersionOut):
    """A version whole: what it prints, next to the facts it came from."""

    # None for a version from before resumes were validated.
    validation: ValidationOut | None
    facts: FactsBundle
    # What the resume prints: what the PDF leaves out is not here.
    content: AdaptedResume
    pages: int
    # Whether you applied with it: it can no longer be edited.
    sent: bool

    @classmethod
    def of(cls, resume: ResumeVersion) -> Self:
        version = ResumeVersionOut.model_validate(resume.version)
        return cls(
            **dict(version),
            validation=_validation(resume.validation),
            facts=resume.facts,
            content=resume.content,
            pages=resume.pages,
            sent=resume.sent,
        )


def _validation(report: ValidationReport | None) -> ValidationOut | None:
    return None if report is None else ValidationOut.of(report)


# Checked by its shape only, and stored as written. Without the scheme, the
# link in the PDF would lead nowhere.
Url = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^https?://\S+$")
]
Email = Annotated[
    str, StringConstraints(strip_whitespace=True, pattern=r"^[^@\s]+@[^@\s]+$")
]

# Years are limited to catch a typo like 0203. As text, months compare in the
# order of time.
MonthText = Annotated[
    str, StringConstraints(pattern="^(19|20)[0-9]{2}-(0[1-9]|1[0-2])$")
]


class _WholeIn(BaseModel):
    """Something stored whole. No field has a default, not even those that can
    be null.

    Saving replaces what there was, so a field left out would erase what the
    user wrote. It is a 422 instead.
    """

    model_config = ConfigDict(extra="forbid")


class LinkIn(_WholeIn):
    label: Word
    url: Url


class ProfileIn(_WholeIn):
    full_name: Word
    headline: Word
    location: Word
    email: Email
    phone: Word | None
    links: list[LinkIn]
    facts_language: Language
    summary: Word | None


class ExperienceIn(_WholeIn):
    role: Word
    company: Word
    location: Word | None
    start_date: MonthText
    end_date: MonthText | None
    stack: list[Word]
    bullets: list[Word]

    @model_validator(mode="after")
    def _ends_after_it_starts(self) -> Self:
        if self.end_date is not None and self.end_date < self.start_date:
            raise ValueError("it ends before it starts")
        return self


class ProjectIn(_WholeIn):
    name: Word
    kind: Word | None
    repo_url: Url | None
    live_url: Url | None
    stack: list[Word]
    bullets: list[Word]


class EducationIn(_WholeIn):
    degree: Word
    institution: Word
    location: Word | None
    graduation_date: MonthText | None


class SkillIn(_WholeIn):
    category: Word
    name: Word


class CertificationIn(_WholeIn):
    name: Word
    issuer: Word
    issued_date: MonthText | None
    url: Url | None


class FactsIn(_WholeIn):
    """The first resume of the user, as they reviewed it."""

    profile: ProfileIn
    experiences: list[ExperienceIn]
    projects: list[ProjectIn]
    education: list[EducationIn]
    skills: list[SkillIn]
    certifications: list[CertificationIn]

    # Without either there is nothing to adapt to a posting.
    @model_validator(mode="after")
    def _has_something_done(self) -> Self:
        if not self.experiences and not self.projects:
            raise ValueError("add a job or a project")
        return self


class TypedIn(BaseModel):
    """What the user tells about themselves, in their own words."""

    model_config = ConfigDict(extra="forbid")

    text: str


class ModelOut(BaseModel):
    """A model that the app is set up to ask."""

    name: str
    # The line of .env its key goes in; null for a local model, which has none.
    key: str | None
    # The key is set, or not needed. It may still be refused.
    ready: bool
    # It runs on the user's own computer: nothing is sent, and nothing is paid.
    local: bool

    @classmethod
    def of(cls, model: ModelChoice) -> Self:
        return cls(
            name=model.name,
            key=model.key_variable,
            ready=model.ready,
            local=model.local,
        )


class ModelsOut(BaseModel):
    """The model of each task."""

    # Adapts the resume to a posting.
    resume: ModelOut
    # Reads a resume, or what the user types about themselves.
    import_: ModelOut = Field(serialization_alias="import")
    # Summarizes a posting.
    summary: ModelOut


class AdaptedBulletIn(_WholeIn):
    # '' for one the user has just added: the answer has the id it was given.
    source_id: str
    text: Word


class AdaptedEntryIn(_WholeIn):
    id: int
    bullets: list[AdaptedBulletIn]


class TranslationIn(_WholeIn):
    original: str
    translation: Word


class ResumeContentIn(_WholeIn):
    """What a resume adapted to a posting says, as the user edited it.

    The shape of AdaptedResume, with no text left empty but the summary and the
    interest.
    """

    headline: Word
    # '' for none.
    summary: Annotated[str, StringConstraints(strip_whitespace=True)]
    experiences: list[AdaptedEntryIn]
    projects: list[AdaptedEntryIn]
    skills_highlighted: list[int]
    translations: list[TranslationIn]
    # Why the user wants the job; it is not printed. '' for none, and null to leave
    # the one there is: a model may have written another since it was read.
    interest: Annotated[str, StringConstraints(strip_whitespace=True)] | None


class ApplicationIn(_WholeIn):
    """What the user says of an application."""

    status: ApplicationStatus
    # The resume sent: a version adapted to the same posting.
    resume_version_id: int | None
    notes: Word | None


# Once each, in the order of the sightings: best source first.
def _sources(job: Job) -> list[str]:
    return list(dict.fromkeys(sighting.source for sighting in job.sightings))
