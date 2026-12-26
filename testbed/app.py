"""Job Radar with a fake model and fake sources, to run tests against.

The API, the screen and Postgres are the real ones. Only what costs money or is
not ours is replaced, as tests/integration/conftest.py does.
"""

import json
import os
import time
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated

from fastapi import FastAPI, Query
from pydantic import BaseModel

from jobradar.adapters.persistence.db import get_sessionmaker
from jobradar.api.dependencies import (
    import_model,
    job_sources,
    resume_model,
    summary_model,
)
from jobradar.api.main import app as jobradar
from jobradar.config import get_settings
from jobradar.domain.entities import JobData
from jobradar.domain.interest import Interest
from jobradar.ports.llm import LLMError, LLMResult, LLMUsage
from testbed.seed import DEFAULT_POSTINGS, fill
from tests.fakes import FakeSource

# A reset empties every table: never those of a database someone wants to keep.
_database = (get_settings().database_url.path or "").removeprefix("/")
if not _database.endswith("_test"):
    raise RuntimeError(
        f"the testbed empties its database, so its name must end in _test: {_database}"
    )

# How long the model takes. Requests sent together only meet while one of them
# waits: with an instant answer they would hardly ever, and a test would pass by
# luck.
MODEL_SECONDS = float(os.environ.get("MODEL_SECONDS", "3"))
SOURCE_SECONDS = 2


class SlowModel:
    """Returns the jobs of the facts as they are, but for one invention.

    It adds Kubernetes, which the seeded facts lack, to the first bullet: the
    validator has something to find. Asked only why the user wants the job, it
    gives back their reason.
    """

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        time.sleep(MODEL_SECONDS)
        if schema is Interest:
            _, given, reason = user.partition("The candidate's reason:\n")
            text = reason if given else "You review every change, and so do I."
            usage = LLMUsage("testbed", 5000, 200, Decimal("0.03"), "testbed")
            return LLMResult(schema.model_validate({"text": text}), "testbed", (usage,))
        _, found, after = user.partition("Facts:\n")
        if not found:
            raise LLMError("the model of the testbed only adapts resumes")
        facts, _ = json.JSONDecoder().raw_decode(after)
        jobs = [
            {"id": job["id"], "bullets": job["bullets"]} for job in facts["experiences"]
        ]
        if jobs and jobs[0]["bullets"]:
            jobs[0]["bullets"][0]["text"] += " It ran on Kubernetes."
        answer = {
            "headline": facts["headline"],
            "summary": facts["summary"] or "",
            "experiences": jobs,
            "projects": [],
            "skills_highlighted": [skill["id"] for skill in facts["skills"]],
            "translations": [],
            "interest": "You ship small changes, and that is how I like to work.",
        }
        usage = LLMUsage("testbed", 6000, 1500, Decimal("0.07"), "testbed")
        return LLMResult(schema.model_validate(answer), "testbed", (usage,))


class SlowReader:
    """Reads the same in every posting."""

    def complete_structured[T: BaseModel](
        self,
        *,
        system: str,
        user: str,
        schema: type[T],
        max_tokens: int = 16000,
    ) -> LLMResult[T]:
        time.sleep(MODEL_SECONDS)
        answer = {
            "work": "Own what you build, from the first draft to its maintenance.",
            "requirements": ["Clear writing", "Work with other areas"],
            "place": "",
            "contract": "",
            "hours": "",
            "on_call": "On-call one week out of six",
            "in_person": "",
            "clearance": "",
            "language": "",
        }
        usage = LLMUsage("testbed", 2300, 300, Decimal("0.01"), "testbed")
        return LLMResult(schema.model_validate(answer), "testbed", (usage,))


class SlowSource(FakeSource):
    """Lists three postings, after a while."""

    def __init__(self) -> None:
        titles = ("Data Engineer", "QA Engineer", "Backend Engineer")
        super().__init__(
            "getonboard",
            [(str(n), self._posting(n, title)) for n, title in enumerate(titles)],
        )

    def fetch(self):
        time.sleep(SOURCE_SECONDS)
        return super().fetch()

    @staticmethod
    def _posting(number: int, title: str) -> JobData:
        return JobData(
            company="Synced Example",
            title=title,
            url=f"https://getonboard.example/{number}",
            description_md="We need someone who writes Python and tests it.",
            region_hint=None,
            eligibility=None,
            remote_modality=None,
            salary_raw=None,
            posted_at=datetime.now(UTC),
            expires_at=None,
            language="en",
            seniority_hint=None,
            applications_count=None,
            source_slug="getonboard",
        )


jobradar.dependency_overrides[resume_model] = SlowModel
jobradar.dependency_overrides[import_model] = SlowModel
jobradar.dependency_overrides[summary_model] = SlowReader
jobradar.dependency_overrides[job_sources] = lambda: (SlowSource(),)


def _reset(postings: int, facts: bool) -> None:
    with get_sessionmaker()() as session:
        fill(session, postings=postings, facts=facts)


@asynccontextmanager
async def _filled(_: FastAPI) -> AsyncIterator[None]:
    _reset(DEFAULT_POSTINGS, facts=True)
    yield


# Its own app, with Job Radar inside: /testbed/reset has to come before the
# screen, which answers any address that is not the API's.
testbed = FastAPI(lifespan=_filled, docs_url=None, redoc_url=None, openapi_url=None)


@testbed.post("/testbed/reset")
def reset(
    postings: Annotated[int, Query(ge=0, le=20_000)] = DEFAULT_POSTINGS,
    facts: bool = True,
) -> dict[str, int | bool]:
    """Empty the database and fill it again, always with the same.

    Args:
        facts: Whether there is a resume; without one, the app starts at the
            welcome.
    """
    _reset(postings, facts)
    return {"postings": postings, "facts": facts}


testbed.mount("/", jobradar)
