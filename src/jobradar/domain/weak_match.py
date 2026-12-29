"""Which postings a profile shows apart, because the user would only start in them.

Someone can be senior and still a beginner in what they have not worked with. So a
posting in a field that is not theirs, or that names few of the technologies in their
resume, is worth reading only if it takes beginners, and only by whom would take such
a job. What the fields are, and how few is few, is for each profile to say: with
neither, nothing is weak.
"""

from jobradar.domain.entities import SearchProfile, StoredPosting
from jobradar.domain.level import accepts_beginners, takes_beginners
from jobradar.domain.match import TechOnFile
from jobradar.domain.prefilter import first_mention


def is_weak(
    posting: StoredPosting, profile: SearchProfile, on_file: TechOnFile
) -> bool:
    """Whether to show it apart from what the profile shows.

    Args:
        on_file: The technologies in the user's facts.
    """
    other_field = first_mention(posting.title, profile.beginner_keywords) is not None
    if not other_field and not _names_few(posting, profile, on_file):
        return False
    return not (
        accepts_beginners(profile.seniority_levels)
        and takes_beginners(
            posting.title, posting.description_md, posting.seniority_hint
        )
    )


def _names_few(
    posting: StoredPosting, profile: SearchProfile, on_file: TechOnFile
) -> bool:
    # Without a technology on file, everything would be weak.
    if profile.min_tech_match is None or not on_file.any:
        return False
    text = f"{posting.title}\n{posting.description_md or ''}"
    found = on_file.match(posting.company, text)
    if found is None:
        return False
    named = len(found.on_file) + len(found.not_on_file)
    # In whole numbers: 2 of 5 is 40%, not a bit less.
    return 100 * len(found.on_file) < profile.min_tech_match * named
