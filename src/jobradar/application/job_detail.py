from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import (
    ApplicationRow,
    JobPostingRow,
    PostingSummaryRow,
)
from jobradar.adapters.persistence.repositories.applications import application_to
from jobradar.adapters.persistence.repositories.facts import load_facts
from jobradar.adapters.persistence.repositories.llm_calls import spent_on
from jobradar.adapters.persistence.repositories.posting_queries import (
    Sighting,
    eligibility_of,
    get_posting,
    sightings_by_posting,
)
from jobradar.adapters.persistence.repositories.posting_summaries import (
    current_summary,
)
from jobradar.adapters.persistence.repositories.search_profiles import (
    to_search_profile,
)
from jobradar.application.errors import NotFoundError
from jobradar.application.search_profiles import chosen_profile
from jobradar.domain.entities import SearchProfile, Status
from jobradar.domain.match import Match, match
from jobradar.domain.places import PlaceMark, place_mark
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.years import YearsAsked, years_asked


@dataclass(frozen=True)
class Job:
    """A posting and where it is listed.

    Attributes:
        posting: The stored posting.
        sightings: Its listings, best source first.
        place: What it says of hiring where the user is; None if nothing, or
            if no profile says where that is.
        years: The years of experience it asks for; None if it gives no figure.
    """

    posting: JobPostingRow
    sightings: list[Sighting]
    place: PlaceMark | None
    years: YearsAsked | None


@dataclass(frozen=True)
class JobDetail(Job):
    """A posting, with what the list does not need.

    Attributes:
        application: The user's application to it; None if there is none.
        match: The technologies it names that are in the facts, and those that
            are not; None if there is nothing to compare.
        spent_usd: What the models have cost for it; None if a price is missing.
        summary: What a model read in the text it has now; None if none has.
    """

    application: ApplicationRow | None
    match: Match | None
    spent_usd: Decimal | None
    summary: PostingSummaryRow | None


def place_of(posting: JobPostingRow, profile: SearchProfile) -> PlaceMark | None:
    """What the posting says of hiring where the profile says the user is."""
    return place_mark(
        posting.description_md,
        eligibility_of(posting),
        profile.country,
        profile.regions,
    )


def get_job(
    session: Session, posting_id: int, *, profile_id: int | None = None
) -> JobDetail:
    """The posting, open or closed. Reading it does not mark it as seen.

    Args:
        profile_id: The profile that says where the user is; None uses the
            default one.

    Raises:
        NotFoundError: No posting, or no profile, has this id.
    """
    profile = to_search_profile(chosen_profile(session, profile_id))
    posting = find_posting(session, posting_id)
    sightings = sightings_by_posting(session, [posting_id])
    return JobDetail(
        posting,
        sightings.get(posting_id, []),
        place_of(posting, profile),
        years_asked(posting.description_md),
        application_to(session, posting_id),
        match(
            posting.company,
            f"{posting.title}\n{posting.description_md or ''}",
            load_facts(session),
            default_vocabulary(),
        ),
        spent_on(session, posting_id),
        current_summary(session, posting_id, posting.description_md or ""),
    )


def set_status(
    session: Session, posting_id: int, status: Status, *, profile_id: int | None = None
) -> JobDetail:
    """Store what the user did with the posting, and commit.

    Args:
        profile_id: As in get_job.

    Raises:
        NotFoundError: No posting, or no profile, has this id.
    """
    # Before anything is stored: a request that is refused changes nothing.
    chosen_profile(session, profile_id)
    find_posting(session, posting_id).status = status
    session.commit()
    return get_job(session, posting_id, profile_id=profile_id)


def find_posting(session: Session, posting_id: int) -> JobPostingRow:
    """The stored posting.

    Raises:
        NotFoundError: No posting has this id.
    """
    posting = get_posting(session, posting_id)
    if posting is None:
        raise NotFoundError(f"posting {posting_id} not found")
    return posting
