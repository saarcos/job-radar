from collections.abc import Iterable, Mapping
from dataclasses import replace
from typing import Any

from jobradar.domain.entities import JobData

# Fields only some sources publish. Each one takes the first non-null value in
# priority order (IMPLEMENTATION.md §0.19): taking them from the best source
# would lose We Work Remotely's expires_at whenever Get on Board lists the same
# posting. Every other field (company, title, url, description_md, language,
# posted_at, source_slug) comes as one block from the best source, so a title
# never travels with another source's description.
SPARSE_FIELDS = (
    "expires_at",
    "seniority_hint",
    "remote_modality",
    "salary_raw",
    "applications_count",
    "region_hint",
    # Travels with region_hint, not with the description.
    "eligibility",
)


def merge_by_priority(
    jobs: Iterable[JobData], priority: Mapping[str, int]
) -> list[JobData]:
    """One posting per canonical key, merged across the sources that list it.

    Args:
        jobs: The postings of one sync, from every source.
        priority: Each source's priority by slug, as in the sources table; the
            lowest wins.

    Returns:
        One JobData per canonical key, in order of first arrival.
    """
    by_key: dict[str, dict[str, JobData]] = {}
    for job in jobs:
        # Within one source the first posting wins whole: two postings of one
        # source with the same key are two listings, and mixing their fields
        # would describe neither.
        by_key.setdefault(job.canonical_key, {}).setdefault(job.source_slug, job)
    return [
        _merge(list(per_source.values()), priority) for per_source in by_key.values()
    ]


def _merge(candidates: list[JobData], priority: Mapping[str, int]) -> JobData:
    ranked = sorted(candidates, key=lambda job: priority[job.source_slug])
    sparse: dict[str, Any] = {
        field: next(
            (value for job in ranked if (value := getattr(job, field)) is not None),
            None,
        )
        for field in SPARSE_FIELDS
    }
    return replace(ranked[0], **sparse)
