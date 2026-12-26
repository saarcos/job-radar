import pytest

from jobradar.domain.adaptation import (
    AdaptedBullet,
    AdaptedEntry,
    AdaptedResume,
    Translation,
    adapt,
    printed,
    with_jobs,
)
from jobradar.domain.facts import (
    Bullet,
    Certification,
    Education,
    Experience,
    FactsBundle,
    Profile,
    Project,
    Skill,
)
from jobradar.domain.language import Language
from jobradar.domain.tech_vocabulary import default_vocabulary
from jobradar.domain.validation import validate

PROFILE = Profile(
    full_name="Ana Pérez",
    headline="Desarrolladora Backend",
    location="Lima, Perú",
    email="ana@example.com",
    phone=None,
    links=(),
    facts_language="es",
    summary="Construyo servicios.",
)
API_JOB = Experience(
    id=1,
    role="Desarrolladora",
    company="Acme",
    location="Remoto",
    start_date="2023-01",
    end_date=None,
    stack=("Go",),
    bullets=(Bullet(1, "Diseñé la API."), Bullet(2, "Migré la base.")),
)
QA_JOB = Experience(
    id=2,
    role="Analista QA",
    company="Globex",
    location="Remoto",
    start_date="2021-01",
    end_date="2022-12",
    stack=(),
    bullets=(Bullet(3, "Probé la app."),),
)
SHOP = Project(
    id=1,
    name="Tienda",
    kind="Proyecto personal",
    repo_url=None,
    live_url=None,
    stack=(),
    bullets=(Bullet(1, "Armé el carrito."),),
)
BLOG = Project(
    id=2,
    name="Blog",
    kind=None,
    repo_url=None,
    live_url=None,
    stack=(),
    bullets=(Bullet(2, "Escribí el editor."),),
)
FACTS = FactsBundle(
    profile=PROFILE,
    experiences=(API_JOB, QA_JOB),
    projects=(SHOP, BLOG),
    education=(Education(1, "Ingeniería", "Universidad", "Lima, Perú", None),),
    skills=(
        Skill(1, "Lenguajes", "Python"),
        Skill(2, "Lenguajes", "Java"),
        Skill(3, "Herramientas", "Docker"),
        Skill(4, "Idiomas", "Español (nativo)"),
    ),
    certifications=(Certification(1, "Scrum", "Scrum.org", None, None),),
)


def answer(**changes: object) -> AdaptedResume:
    values: dict[str, object] = {
        "headline": "Backend Developer",
        "summary": "I build services.",
        "experiences": [
            AdaptedEntry(
                id=1,
                bullets=[
                    AdaptedBullet(source_id="exp:2", text="Migrated the database."),
                    AdaptedBullet(source_id="exp:1", text="Designed the API."),
                ],
            )
        ],
        "projects": [
            AdaptedEntry(
                id=2,
                bullets=[
                    AdaptedBullet(source_id="proj:2", text="Wrote the editor."),
                ],
            )
        ],
        "skills_highlighted": [3, 1],
        "translations": [],
        "interest": "You ship every day, as I do.",
    }
    return AdaptedResume.model_validate(values | changes)


def texts(bullets: tuple[Bullet, ...]) -> list[str]:
    return [bullet.text for bullet in bullets]


def test_headline_and_summary_are_the_models() -> None:
    profile = adapt(FACTS, answer(), "en").profile

    assert profile is not None
    assert (profile.headline, profile.summary) == (
        "Backend Developer",
        "I build services.",
    )
    assert profile.email == "ana@example.com"


def test_an_empty_summary_is_not_printed() -> None:
    profile = adapt(FACTS, answer(summary=""), "en").profile

    assert profile is not None
    assert profile.summary is None


def test_bullets_are_the_chosen_ones_in_the_models_order() -> None:
    job = adapt(FACTS, answer(), "en").experiences[0]

    assert texts(job.bullets) == ["Migrated the database.", "Designed the API."]
    assert [bullet.id for bullet in job.bullets] == [2, 1]


def test_only_the_jobs_listed_are_printed_in_their_order() -> None:
    reordered = answer(
        experiences=[
            {"id": 2, "bullets": []},
            {"id": 1, "bullets": [{"source_id": "exp:1", "text": "Designed it."}]},
        ]
    )

    jobs = adapt(FACTS, reordered, "en").experiences

    assert [job.company for job in jobs] == ["Globex", "Acme"]
    assert jobs[0].bullets == ()
    assert [job.company for job in adapt(FACTS, answer(), "en").experiences] == ["Acme"]


def test_only_the_chosen_projects_are_printed_in_the_models_order() -> None:
    chosen = answer(
        projects=[{"id": 2, "bullets": []}, {"id": 1, "bullets": []}],
    )

    assert [p.name for p in adapt(FACTS, answer(), "en").projects] == ["Blog"]
    assert [p.name for p in adapt(FACTS, chosen, "en").projects] == ["Blog", "Tienda"]


@pytest.mark.parametrize(
    "source_id",
    [
        "exp:99",  # no such bullet
        "exp:3",  # a bullet of the other job
        "proj:1",  # a bullet of a project
        "1",
    ],
)
def test_a_bullet_that_is_not_of_that_job_is_not_printed(source_id: str) -> None:
    wrong = answer(
        experiences=[
            {"id": 1, "bullets": [{"source_id": source_id, "text": "Made it up."}]}
        ]
    )

    assert adapt(FACTS, wrong, "en").experiences[0].bullets == ()


def test_what_is_repeated_is_printed_once() -> None:
    bullet = {"source_id": "exp:1", "text": "Designed the API."}
    repeated = answer(
        experiences=[{"id": 1, "bullets": [bullet, bullet]}],
        projects=[{"id": 2, "bullets": []}, {"id": 2, "bullets": []}],
        skills_highlighted=[3, 3],
    )

    resume = adapt(FACTS, repeated, "en")

    assert len(resume.experiences[0].bullets) == 1
    assert len(resume.projects) == 1
    assert [skill.id for skill in resume.skills] == [3, 1, 2, 4]


def test_ids_that_do_not_exist_are_ignored() -> None:
    wrong = answer(projects=[{"id": 99, "bullets": []}], skills_highlighted=[99])

    resume = adapt(FACTS, wrong, "en")

    assert resume.projects == ()
    assert resume.skills == FACTS.skills


def test_highlighted_skills_go_first_and_none_is_lost() -> None:
    skills = adapt(FACTS, answer(), "en").skills

    assert [skill.name for skill in skills] == [
        "Docker",
        "Python",
        "Java",
        "Español (nativo)",
    ]


TRANSLATIONS = [
    Translation(original=original, translation=translation)
    for original, translation in [
        ("Desarrolladora", "Developer"),
        ("Remoto", "Remote"),
        ("Lima, Perú", "Lima, Peru"),
        ("Proyecto personal", "Personal project"),
        ("Tienda", "Shop"),
        ("Ingeniería", "Engineering"),
        ("Lenguajes", "Languages"),
        ("Español (nativo)", "Spanish (native)"),
        ("Acme", "Apex"),
    ]
]


def test_free_text_is_translated_into_another_language() -> None:
    resume = adapt(
        FACTS,
        answer(
            translations=TRANSLATIONS,
            projects=[{"id": 1, "bullets": []}],
        ),
        "en",
    )

    job, degree = resume.experiences[0], resume.education[0]
    assert (job.role, job.location) == ("Developer", "Remote")
    assert (degree.degree, degree.location) == ("Engineering", "Lima, Peru")
    project = resume.projects[0]
    assert (project.name, project.kind) == ("Shop", "Personal project")
    assert (resume.skills[1].category, resume.skills[3].name) == (
        "Languages",
        "Spanish (native)",
    )
    assert resume.profile is not None
    assert resume.profile.location == "Lima, Peru"
    # Names are not translated, whatever the model says.
    assert job.company == "Acme"


def test_nothing_is_translated_into_the_language_of_the_facts() -> None:
    resume = adapt(FACTS, answer(translations=TRANSLATIONS), "es")

    assert resume.experiences[0].role == "Desarrolladora"
    assert resume.education == FACTS.education


def test_facts_without_a_profile_cannot_be_adapted() -> None:
    nobody = FactsBundle(None, (), (), (), (), ())

    with pytest.raises(ValueError, match="profile"):
        adapt(nobody, answer(), "en")
    with pytest.raises(ValueError, match="profile"):
        printed(nobody, answer(), "en")


def test_a_job_listed_twice_prints_its_first_entry() -> None:
    twice = answer(
        experiences=[
            {"id": 1, "bullets": [{"source_id": "exp:1", "text": "Designed it."}]},
            {"id": 1, "bullets": [{"source_id": "exp:2", "text": "Migrated it."}]},
        ]
    )

    assert texts(adapt(FACTS, twice, "en").experiences[0].bullets) == ["Designed it."]


def test_the_example_answer_is_one_the_validator_accepts() -> None:
    report = validate(answer(), FACTS, "en", default_vocabulary(), posting="")

    assert report.issues == ()


# Everything adapt() leaves out, at once.
MESSY = answer(
    experiences=[
        {
            "id": 1,
            "bullets": [
                {"source_id": "exp:1", "text": "Designed the API."},
                {"source_id": "exp:1", "text": "Designed it again."},
                {"source_id": "exp:3", "text": "Tested the app."},  # the QA job's
                {"source_id": "exp:99", "text": "Made it up."},
            ],
        },
        {"id": 1, "bullets": [{"source_id": "exp:2", "text": "Migrated it."}]},
        {"id": 99, "bullets": []},
    ],
    projects=[
        {"id": 2, "bullets": [{"source_id": "proj:1", "text": "Built the cart."}]},
        {"id": 2, "bullets": []},
        {"id": 99, "bullets": []},
    ],
    skills_highlighted=[3, 99, 3, 1],
    translations=[
        *TRANSLATIONS,
        Translation(original="Remoto", translation="Remote work"),
    ],
)


def test_an_answer_gets_the_jobs_it_is_told_in_their_order() -> None:
    tested = AdaptedEntry(
        id=2, bullets=[AdaptedBullet(source_id="exp:3", text="Tested it.")]
    )
    designed = answer().experiences[0]

    def jobs(entries: list[AdaptedEntry], ids: list[int]) -> list[AdaptedEntry]:
        return with_jobs(FACTS, answer(experiences=entries), ids).experiences

    assert jobs([tested, designed], [1, 2]) == [designed, tested]
    # One the model forgot has no bullets, and one it was not asked for is out.
    assert jobs([tested], [1, 2]) == [AdaptedEntry(id=1, bullets=[]), tested]
    assert jobs([designed, tested], [2]) == [tested]


def test_what_is_wrong_in_the_jobs_of_an_answer_is_still_reported() -> None:
    told = with_jobs(FACTS, MESSY, [2, 1])

    codes = [
        issue.code
        for issue in validate(
            told, FACTS, "en", default_vocabulary(), posting=""
        ).issues
        if issue.field.startswith("experience:")
    ]

    assert codes == ["duplicate_entry", "unknown_entry"]
    # Of a job listed twice, still the first.
    assert printed(FACTS, told, "en").experiences == [
        AdaptedEntry(id=2, bullets=[]),
        *printed(FACTS, MESSY, "en").experiences,
    ]


def test_printed_leaves_out_what_adapt_does_not_print() -> None:
    resume = printed(FACTS, MESSY, "en")

    assert resume.experiences == [
        AdaptedEntry(
            id=1,
            bullets=[AdaptedBullet(source_id="exp:1", text="Designed the API.")],
        ),
    ]
    assert resume.projects == [AdaptedEntry(id=2, bullets=[])]
    assert resume.skills_highlighted == [3, 1]
    assert (resume.headline, resume.summary, resume.interest) == (
        MESSY.headline,
        MESSY.summary,
        MESSY.interest,
    )


def test_why_the_user_wants_the_job_is_in_no_printed_text() -> None:
    assert adapt(FACTS, answer(), "en") == adapt(FACTS, answer(interest=""), "en")


def test_printed_keeps_only_the_translations_adapt_applies() -> None:
    translations = printed(FACTS, MESSY, "en").translations

    applied = {t.original: t.translation for t in translations}
    # A company is a name, and of a text translated twice the last one is used.
    assert "Acme" not in applied
    assert applied["Remoto"] == "Remote work"
    assert len(translations) == len(TRANSLATIONS) - 1


def test_printed_has_no_translations_into_the_language_of_the_facts() -> None:
    assert printed(FACTS, MESSY, "es").translations == []


ANSWERS = [answer(), answer(translations=TRANSLATIONS), MESSY]


@pytest.mark.parametrize("language", ["en", "es"])
@pytest.mark.parametrize("adapted", ANSWERS, ids=["plain", "translated", "messy"])
def test_what_printed_returns_prints_the_same_as_the_answer(
    adapted: AdaptedResume, language: Language
) -> None:
    once = printed(FACTS, adapted, language)

    assert adapt(FACTS, once, language) == adapt(FACTS, adapted, language)
    assert printed(FACTS, once, language) == once
