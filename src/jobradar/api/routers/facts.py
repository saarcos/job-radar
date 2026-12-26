"""The user's facts.

These routes answer with the classes of domain/facts.py, with no copy of them in
schemas.py: the facts as the API shows them are the facts as they are.

Jobs, projects, education and certifications have the same four routes. Each
/order goes before /{id}, or "order" would be read as an id.
"""

from typing import Any

from fastapi import APIRouter, UploadFile, status

from jobradar.api.dependencies import DbSession, ImportModel
from jobradar.api.schemas import (
    CertificationIn,
    EducationIn,
    ExperienceIn,
    FactsIn,
    ProfileIn,
    ProjectIn,
    SkillIn,
    TypedIn,
)
from jobradar.application.facts import (
    CERTIFICATIONS,
    EDUCATION,
    EXPERIENCES,
    PROJECTS,
    add_item,
    delete_item,
    get_facts,
    reorder,
    replace_item,
    save_first_facts,
    save_profile,
    save_skills,
)
from jobradar.application.import_facts import (
    FactsDraft,
    draft_from_pdf,
    draft_from_text,
)
from jobradar.domain.facts import (
    Certification,
    Education,
    Experience,
    FactsBundle,
    Profile,
    Project,
    Skill,
)

router = APIRouter(tags=["facts"])

_REFUSALS: dict[int | str, dict[str, Any]] = {
    status.HTTP_409_CONFLICT: {"description": "There are facts already"},
    status.HTTP_502_BAD_GATEWAY: {
        "description": "The model gave no answer; `code` is refused_key if the"
        " key was refused"
    },
}


@router.get("/facts")
def read_facts(session: DbSession) -> FactsBundle:
    """Everything the user has written about themselves, in resume order.

    `profile` is null until it is saved for the first time.
    """
    return get_facts(session)


@router.post("/facts/import", responses=_REFUSALS)
def import_pdf(session: DbSession, model: ImportModel, file: UploadFile) -> FactsDraft:
    """Read the user's resume from a PDF, for them to review.

    Asks the model, which costs money and takes a while. Nothing is stored.
    `doubts` has what the PDF does not say as the draft does. A PDF with no
    text, as a scan, is a 422 with `code` no_text.
    """
    return draft_from_pdf(session, model, file.file.read())


@router.post("/facts/import/text", responses=_REFUSALS)
def import_text(session: DbSession, model: ImportModel, body: TypedIn) -> FactsDraft:
    """Write the user's resume from what they tell, for them to review.

    Asks the model, which costs money and takes a while. Nothing is stored.
    `doubts` has the names and numbers that the user did not write.
    """
    return draft_from_text(session, model, body.text)


@router.post(
    "/facts/import/confirm",
    status_code=status.HTTP_201_CREATED,
    responses={
        status.HTTP_409_CONFLICT: {"description": "There are facts already"},
    },
)
def confirm_import(session: DbSession, body: FactsIn) -> FactsBundle:
    """Store the user's first resume whole, once they reviewed it."""
    return save_first_facts(session, body.model_dump())


@router.put("/profile")
def put_profile(session: DbSession, body: ProfileIn) -> Profile:
    """Create the profile, or replace it whole."""
    return save_profile(session, body.model_dump())


@router.put("/skills")
def put_skills(session: DbSession, body: list[SkillIn]) -> tuple[Skill, ...]:
    """Replace every skill with these, in this order."""
    return save_skills(session, [skill.model_dump() for skill in body])


@router.post("/experiences", status_code=status.HTTP_201_CREATED)
def add_experience(session: DbSession, body: ExperienceIn) -> Experience:
    """Store a job with its bullets, after every other one."""
    return add_item(session, EXPERIENCES, body.model_dump())


@router.put("/experiences/order", status_code=status.HTTP_204_NO_CONTENT)
def order_experiences(session: DbSession, ids: list[int]) -> None:
    """Put the jobs in this order. 409 unless it lists each of them once."""
    reorder(session, EXPERIENCES, ids)


@router.put("/experiences/{item_id}")
def put_experience(session: DbSession, item_id: int, body: ExperienceIn) -> Experience:
    """Replace a job whole, bullets included; it keeps its place."""
    return replace_item(session, EXPERIENCES, item_id, body.model_dump())


@router.delete("/experiences/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_experience(session: DbSession, item_id: int) -> None:
    """Delete a job with its bullets."""
    delete_item(session, EXPERIENCES, item_id)


@router.post("/projects", status_code=status.HTTP_201_CREATED)
def add_project(session: DbSession, body: ProjectIn) -> Project:
    """Store a project with its bullets, after every other one."""
    return add_item(session, PROJECTS, body.model_dump())


@router.put("/projects/order", status_code=status.HTTP_204_NO_CONTENT)
def order_projects(session: DbSession, ids: list[int]) -> None:
    """Put the projects in this order. 409 unless it lists each of them once."""
    reorder(session, PROJECTS, ids)


@router.put("/projects/{item_id}")
def put_project(session: DbSession, item_id: int, body: ProjectIn) -> Project:
    """Replace a project whole, bullets included; it keeps its place."""
    return replace_item(session, PROJECTS, item_id, body.model_dump())


@router.delete("/projects/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_project(session: DbSession, item_id: int) -> None:
    """Delete a project with its bullets."""
    delete_item(session, PROJECTS, item_id)


@router.post("/education", status_code=status.HTTP_201_CREATED)
def add_education(session: DbSession, body: EducationIn) -> Education:
    """Store a degree, after every other one."""
    return add_item(session, EDUCATION, body.model_dump())


@router.put("/education/order", status_code=status.HTTP_204_NO_CONTENT)
def order_education(session: DbSession, ids: list[int]) -> None:
    """Put the degrees in this order. 409 unless it lists each of them once."""
    reorder(session, EDUCATION, ids)


@router.put("/education/{item_id}")
def put_education(session: DbSession, item_id: int, body: EducationIn) -> Education:
    """Replace a degree whole, but for its place."""
    return replace_item(session, EDUCATION, item_id, body.model_dump())


@router.delete("/education/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_education(session: DbSession, item_id: int) -> None:
    """Delete a degree."""
    delete_item(session, EDUCATION, item_id)


@router.post("/certifications", status_code=status.HTTP_201_CREATED)
def add_certification(session: DbSession, body: CertificationIn) -> Certification:
    """Store a certification, after every other one."""
    return add_item(session, CERTIFICATIONS, body.model_dump())


@router.put("/certifications/order", status_code=status.HTTP_204_NO_CONTENT)
def order_certifications(session: DbSession, ids: list[int]) -> None:
    """Put the certifications in this order. 409 unless it lists each of them once."""
    reorder(session, CERTIFICATIONS, ids)


@router.put("/certifications/{item_id}")
def put_certification(
    session: DbSession, item_id: int, body: CertificationIn
) -> Certification:
    """Replace a certification whole, but for its place."""
    return replace_item(session, CERTIFICATIONS, item_id, body.model_dump())


@router.delete("/certifications/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_certification(session: DbSession, item_id: int) -> None:
    """Delete a certification."""
    delete_item(session, CERTIFICATIONS, item_id)
