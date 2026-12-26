"""What the testbed's database starts with: made up, and the same every time."""

import random
import time
from datetime import UTC, datetime, timedelta

from psycopg.errors import LockNotAvailable
from sqlalchemy import text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import Base, SearchProfileRow
from jobradar.adapters.persistence.repositories.postings import (
    save_sightings,
    source_id_of,
    upsert_postings,
)
from jobradar.application.facts import save_first_facts
from jobradar.domain.entities import JobData, RawJob

DEFAULT_POSTINGS = 1000

# Not the source that the testbed syncs: a sync closes what its source stopped
# listing, and would close every one of these.
_SOURCE = "weworkremotely"

# Postgres takes at most 65535 values per statement, and a posting has 17.
_BATCH = 1000

# More than any request of the testbed takes.
_LOCK_SECONDS = 20

# As long as the median of 1245 real descriptions on 2026-12-21, in characters.
_DESCRIPTION_LENGTH = 5200

WORDS = [
    "python", "react", "qa", "backend", "typescript",
    "fastapi", "playwright", "selenium", "sql", "postgres",
]  # fmt: skip

_TITLES = [
    "Backend Engineer", "Frontend Engineer", "QA Automation Engineer",
    "Data Engineer", "Product Designer", "Support Specialist", "Sales Manager",
]  # fmt: skip

# With accents, dashes and quotes, as the real ones: comparing text without
# them is most of the work of the list.
_SENTENCES = [
    "We are a distributed team that ships small changes every day.",
    "You will work with people in São Paulo, Bogotá and Kraków — mostly async.",
    "Trabajamos con autonomía y buena comunicación entre las áreas.",
    "The role includes on-call shifts, one week out of six.",
    "Buscamos a alguien con experiencia en diseño de soluciones.",
    "We’re looking for someone who writes clearly and asks “why”.",
    "Benefits include paid leave, equipment and a yearly budget for learning.",
    "You will own what you build, from the first draft to its maintenance.",
]

FACTS = {
    "profile": {
        "full_name": "Ada Example",
        "headline": "Backend Developer",
        "location": "Lima, Peru",
        "email": "ada@example.com",
        "phone": None,
        "links": [{"label": "GitHub", "url": "https://github.com/ada-example"}],
        "facts_language": "en",
        "summary": "Backend developer who tests what she writes.",
    },
    "experiences": [
        {
            "role": "Backend Developer",
            "company": "Acme",
            "location": "Remote",
            "start_date": "2023-01",
            "end_date": None,
            "stack": ["Python", "FastAPI", "PostgreSQL"],
            "bullets": [
                "Designed the API that the mobile app uses.",
                "Cut the nightly import from 40 to 12 minutes.",
            ],
        },
        {
            "role": "QA Analyst",
            "company": "Globex",
            "location": "Lima, Peru",
            "start_date": "2021-03",
            "end_date": "2022-12",
            "stack": ["Python", "pytest"],
            "bullets": ["Wrote the regression suite of the billing module."],
        },
    ],
    "projects": [],
    "education": [
        {
            "degree": "Computer Science",
            "institution": "Example University",
            "location": "Lima, Peru",
            "graduation_date": "2020-12",
        }
    ],
    "skills": [
        {"category": "Languages", "name": "Python"},
        {"category": "Testing", "name": "pytest"},
    ],
    "certifications": [],
}


def fill(session: Session, *, postings: int, facts: bool) -> None:
    """Empty the database and fill it, and commit.

    Args:
        postings: How many open postings, all of them new.
        facts: Whether to store a resume.
    """
    _empty(session)
    session.add(_profile("All postings", [], is_default=True))
    session.add(_profile("Ten words", WORDS, is_default=False))
    source_id = source_id_of(session, _SOURCE)
    now = datetime.now(UTC)
    for start in range(0, postings, _BATCH):
        end = min(start + _BATCH, postings)
        jobs = [_posting(number, now) for number in range(start, end)]
        ids, _ = upsert_postings(session, jobs)
        # Its link does as the id the source would give it: there is one of each.
        sightings = [(source_id, RawJob(job.url, job.url, {}), job) for job in jobs]
        save_sightings(session, sightings, ids)
    if facts:
        save_first_facts(session, FACTS)
    session.commit()


# Every table but the sources, which a migration seeds. alembic_version is not
# among the models. RESTART IDENTITY: the same ids every time.
def _empty(session: Session) -> None:
    tables = [name for name in Base.metadata.tables if name != "sources"]
    _lock(session, tables)
    session.execute(text(f"TRUNCATE {', '.join(tables)} RESTART IDENTITY"))


def _lock(session: Session, tables: list[str]) -> None:
    """Take every table at once, when no request is using any of them.

    The page of the test before may still be asking for something. TRUNCATE takes
    the tables one by one, and waiting for one with others taken is a deadlock if
    that request needs one of those.
    """
    lock = text(f"LOCK TABLE {', '.join(tables)} IN ACCESS EXCLUSIVE MODE NOWAIT")
    deadline = time.monotonic() + _LOCK_SECONDS
    while True:
        try:
            session.execute(lock)
            return
        except OperationalError as error:
            # Lets go of those it took.
            session.rollback()
            if (
                not isinstance(error.orig, LockNotAvailable)
                or time.monotonic() > deadline
            ):
                raise
            time.sleep(0.05)


def _profile(name: str, words: list[str], *, is_default: bool) -> SearchProfileRow:
    return SearchProfileRow(
        name=name,
        include_keywords=words,
        exclude_keywords=[],
        exclude_seniority=[],
        is_default=is_default,
    )


def _posting(number: int, now: datetime) -> JobData:
    # Seeded with the number: the same posting whatever how many there are.
    chance = random.Random(number)
    sentences: list[str] = []
    while sum(map(len, sentences)) < _DESCRIPTION_LENGTH:
        sentences.append(chance.choice(_SENTENCES))
    # Two descriptions in five name a technology, wherever it falls.
    if number % 5 < 2:
        place = chance.randrange(len(sentences))
        sentences.insert(place, f"You know {chance.choice(WORDS)} well.")
    return JobData(
        company=f"Example {number}",
        title=chance.choice(_TITLES),
        url=f"https://weworkremotely.example/{number}",
        description_md="\n\n".join(sentences),
        region_hint="Anywhere",
        eligibility=None,
        remote_modality="fully_remote",
        salary_raw=None,
        # Within the 60 days a profile shows, the first one the newest.
        posted_at=now - timedelta(minutes=5 * number),
        expires_at=None,
        language="en",
        seniority_hint=None,
        applications_count=None,
        source_slug=_SOURCE,
    )
