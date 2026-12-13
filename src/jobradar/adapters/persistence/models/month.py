from datetime import date

from sqlalchemy import Date, Dialect
from sqlalchemy.types import TypeDecorator


class Month(TypeDecorator[str]):
    """A month: '2024-05' in Python, the first day of that month in Postgres.

    Only this class knows there is a day. With real days, a job from 2024-05-20
    to 2024-05-01 would break the table's CHECK, though both are the same month.
    """

    impl = Date
    # The type has no settings of its own, so queries that use it can share
    # their compiled SQL.
    cache_ok = True

    def process_bind_param(self, value: str | None, dialect: Dialect) -> date | None:
        return None if value is None else date.fromisoformat(f"{value}-01")

    def process_result_value(self, value: date | None, dialect: Dialect) -> str | None:
        return None if value is None else value.isoformat()[:7]
