from jobradar.adapters.sources.getonboard import GetOnBoardSource
from jobradar.adapters.sources.himalayas import HimalayasSource
from jobradar.adapters.sources.weworkremotely import WeWorkRemotelySource
from jobradar.ports.job_source import JobSource


def sources_for(country: str | None) -> tuple[JobSource, ...]:
    """Every source the sync runs, for someone who lives in this country.

    Typed with the port, so mypy checks that each adapter has what JobSource
    asks for: a missing or mistyped method fails the type check here, not the
    first sync.

    Args:
        country: As an ISO 3166-1 alpha-2 code; None if they do not say. The
            other sources list everything they have, and the prefilter compares
            it with each profile.
    """
    return (GetOnBoardSource(), WeWorkRemotelySource(), HimalayasSource(country))
