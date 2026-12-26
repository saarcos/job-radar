"""What the user adds to an adapted resume by hand.

Everything a resume prints comes from its facts. A bullet the user adds becomes
one of them, in the copy that the version keeps and not in the user's own. From
there it is printed, checked and given to a model as any other.
"""

from collections.abc import Iterable, Iterator, Mapping
from dataclasses import replace
from itertools import count

from jobradar.domain.adaptation import AdaptedBullet, AdaptedEntry, AdaptedResume
from jobradar.domain.facts import Bullet, Experience, FactsBundle, Project


def with_added_bullets(
    facts: FactsBundle, stored: AdaptedResume, edited: AdaptedResume
) -> tuple[FactsBundle, AdaptedResume]:
    """The facts with the bullets the user added, and the resume with their ids.

    An added bullet says what the user last wrote in it. What a model made of it
    since is not the user's word, even if they save it: it is still checked
    against theirs. One that is left out stays in the facts, to be put back.

    Args:
        facts: The facts of the version.
        stored: What the version said before this edit.
        edited: What it says now. A bullet with no source_id is a new one.
    """
    entries = (*stored.experiences, *stored.projects)
    before = {b.source_id: b.text for entry in entries for b in entry.bullets}
    jobs, experiences = _settle("exp", facts.experiences, edited.experiences, before)
    own, projects = _settle("proj", facts.projects, edited.projects, before)
    return (
        replace(facts, experiences=jobs, projects=own),
        edited.model_copy(update={"experiences": experiences, "projects": projects}),
    )


def _settle[T: (Experience, Project)](
    prefix: str,
    stored: tuple[T, ...],
    edited: Iterable[AdaptedEntry],
    before: Mapping[str, str],
) -> tuple[tuple[T, ...], list[AdaptedEntry]]:
    """The jobs or the projects of the facts, and those of the resume."""
    entries = {entry.id: entry for entry in stored}
    ids = count(max((b.id for entry in stored for b in entry.bullets), default=0) + 1)
    settled: list[AdaptedEntry] = []
    for entry in edited:
        owner = entries.get(entry.id)
        if owner is not None:
            facts, chosen = _bullets(prefix, owner.bullets, entry.bullets, before, ids)
            entries[entry.id] = replace(owner, bullets=facts)
            entry = AdaptedEntry(id=entry.id, bullets=chosen)
        settled.append(entry)
    return tuple(entries.values()), settled


def _bullets(
    prefix: str,
    stored: Iterable[Bullet],
    edited: list[AdaptedBullet],
    before: Mapping[str, str],
    ids: Iterator[int],
) -> tuple[tuple[Bullet, ...], list[AdaptedBullet]]:
    facts = {f"{prefix}:{bullet.id}": bullet for bullet in stored}
    listed = {bullet.source_id for bullet in edited}
    # An edit sent twice, because its answer was lost, finds here what it added.
    unlisted = {
        fact.text: source_id
        for source_id, fact in facts.items()
        if fact.added and source_id not in listed
    }
    chosen: list[AdaptedBullet] = []
    for bullet in edited:
        source_id = bullet.source_id or unlisted.pop(bullet.text, "")
        fact = facts.get(source_id)
        if source_id == "":
            new = Bullet(next(ids), bullet.text, added=True)
            source_id = f"{prefix}:{new.id}"
            facts[source_id] = new
        elif fact is not None and fact.added:
            # strip(): the text of an edit comes without the spaces around it.
            if bullet.text != before.get(source_id, fact.text).strip():
                facts[source_id] = replace(fact, text=bullet.text)
        chosen.append(AdaptedBullet(source_id=source_id, text=bullet.text))
    return tuple(facts.values()), chosen
