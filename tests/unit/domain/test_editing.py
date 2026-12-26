"""The bullets the user adds to an adapted resume by hand, on made-up facts."""

from jobradar.domain.adaptation import (
    AdaptedBullet,
    AdaptedEntry,
    AdaptedResume,
    adapt,
)
from jobradar.domain.editing import with_added_bullets
from jobradar.domain.facts import (
    Bullet,
    Experience,
    FactsBundle,
    Profile,
    Project,
)
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import validate

FACTS = FactsBundle(
    profile=Profile(
        full_name="Ana Pérez",
        headline="Analista QA",
        location="Lima, Perú",
        email="ana@example.com",
        phone=None,
        links=(),
        facts_language="es",
        summary=None,
    ),
    experiences=(
        Experience(
            1, "QA", "Acme", None, "2023-01", None, (), (Bullet(1, "Probé la app."),)
        ),
        Experience(
            2, "QA", "Globex", None, "2021-01", "2022-12", (), (Bullet(7, "Probé."),)
        ),
    ),
    projects=(Project(1, "Tienda", None, None, None, (), ()),),
    education=(),
    skills=(),
    certifications=(),
)


def resume(*jobs: AdaptedEntry, projects: tuple[AdaptedEntry, ...] = ()):
    return AdaptedResume(
        headline="QA Analyst",
        summary="",
        experiences=list(jobs),
        projects=list(projects),
        skills_highlighted=[],
        translations=[],
        interest="",
    )


def entry(entry_id: int, *bullets: tuple[str, str]) -> AdaptedEntry:
    return AdaptedEntry(
        id=entry_id,
        bullets=[
            AdaptedBullet(source_id=source, text=text) for source, text in bullets
        ],
    )


def add(facts: FactsBundle, before: AdaptedResume, edited: AdaptedResume):
    ids = [b.id for job in facts.experiences for b in job.bullets]
    return with_added_bullets(facts, before, edited, first_id=max(ids) + 1)


TESTED = ("exp:1", "Tested the app.")
STORED = resume(entry(1, TESTED))
TRAINED = "Trained four developers."


def test_an_added_bullet_is_printed_where_it_was_added() -> None:
    edited = resume(
        entry(1, ("", TRAINED), TESTED), projects=(entry(1, ("", "Built it.")),)
    )

    facts, content = add(FACTS, STORED, edited)

    printed = adapt(facts, content, "en")
    assert [b.text for b in printed.experiences[0].bullets] == [TRAINED, TESTED[1]]
    assert [b.text for b in printed.projects[0].bullets] == ["Built it."]
    # An id is unique among the bullets of every job.
    assert facts.experiences[0].bullets == (
        Bullet(1, "Probé la app."),
        Bullet(8, TRAINED, added=True),
    )
    assert facts.experiences[1] == FACTS.experiences[1]


def test_an_edit_with_no_new_bullet_changes_no_fact() -> None:
    edited = resume(entry(2, ("exp:7", "Rewritten by hand.")), entry(1, TESTED))

    assert add(FACTS, STORED, edited) == (FACTS, edited)


def test_what_the_user_rewrites_of_an_added_bullet_is_what_it_says() -> None:
    facts, stored = add(FACTS, STORED, resume(entry(1, ("", TRAINED))))

    rewritten = resume(entry(1, ("exp:8", "Trained five developers.")))
    facts, _ = add(facts, stored, rewritten)

    assert facts.experiences[0].bullets[1].text == "Trained five developers."


def test_what_a_model_made_of_an_added_bullet_is_not_the_users_word() -> None:
    facts, _ = add(FACTS, STORED, resume(entry(1, ("", TRAINED))))
    # As the model answered it to a note, and then the user only saves.
    by_model = resume(entry(1, ("exp:8", "Trained 40 developers. ")))
    saved = resume(entry(1, ("exp:8", "Trained 40 developers.")))

    after, content = add(facts, by_model, saved)

    assert after == facts
    (issue,) = validate(content, after, "en", default_vocabulary(), posting="").issues
    assert (issue.code, issue.field, issue.found) == ("invented_number", "exp:8", "40")


def test_an_added_bullet_left_out_can_be_put_back() -> None:
    facts, stored = add(FACTS, STORED, resume(entry(1, ("", TRAINED))))

    without, stored = add(facts, stored, resume(entry(1)))
    back, _ = add(without, stored, resume(entry(1, ("exp:8", TRAINED))))

    assert without == back == facts


def test_saving_the_same_twice_adds_it_once() -> None:
    edited = resume(entry(1, ("", TRAINED), ("", "Hired two.")))

    once = add(FACTS, STORED, edited)

    assert add(once[0], once[1], edited) == once


def test_two_added_bullets_with_the_same_text_are_two() -> None:
    edited = resume(entry(1, ("", TRAINED), ("", TRAINED)))

    once = add(FACTS, STORED, edited)

    ids = [bullet.source_id for bullet in once[1].experiences[0].bullets]
    assert ids == ["exp:8", "exp:9"]
    assert add(once[0], once[1], edited) == once


def test_a_bullet_added_to_no_job_of_the_facts_is_not_printed() -> None:
    edited = resume(entry(99, ("", TRAINED)))

    facts, content = add(FACTS, STORED, edited)

    assert facts == FACTS
    assert adapt(facts, content, "en").experiences == ()


# The facts are in Spanish and the resume in English: 'four' is a number only
# in the language the user wrote it in.
def test_an_added_bullet_is_the_word_of_the_user() -> None:
    edited = resume(entry(1, ("", TRAINED)))
    edited.headline = "QA Analyst who trained four developers"

    facts, content = add(FACTS, STORED, edited)

    assert validate(content, facts, "en", default_vocabulary(), posting="").issues == ()
    # Without it, nobody said four.
    (issue,) = validate(
        resume().model_copy(update={"headline": edited.headline}),
        FACTS,
        "en",
        default_vocabulary(),
        posting="",
    ).issues
    assert issue.code == "invented_number"


# In Spanish, 'once' is eleven.
def test_an_added_bullet_is_not_read_in_the_language_of_the_facts() -> None:
    edited = resume(entry(1, ("", "Reviewed the backlog once a week.")))
    edited.summary = "Analyst with 11 years of experience."

    facts, content = add(FACTS, STORED, edited)

    (issue,) = validate(content, facts, "en", default_vocabulary(), posting="").issues
    assert (issue.field, issue.found) == ("summary", "11")
