"""Emptying the testbed while the page of the test before still asks for things."""

import time
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import Engine, func, select, text
from sqlalchemy.orm import Session

from jobradar.adapters.persistence.models import JobPostingRow
from testbed.seed import fill


def test_filling_waits_for_a_request_that_is_still_reading(
    session: Session, sync_engine: Engine
):
    with ThreadPoolExecutor(max_workers=1) as pool, Session(sync_engine) as request:
        request.execute(text("SELECT 1 FROM sync_runs"))
        filling = pool.submit(fill, session, postings=1, facts=False)
        # Time for it to take the tables that it can.
        time.sleep(0.5)
        assert not filling.done()
        # The other way round: the first one that it empties, after the last one.
        request.execute(text("SELECT 1 FROM application_status_changes"))
        request.commit()
        filling.result(timeout=10)

    assert session.scalar(select(func.count()).select_from(JobPostingRow)) == 1
