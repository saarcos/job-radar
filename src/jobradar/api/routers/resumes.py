"""The resumes made from the user's facts."""

from fastapi import APIRouter, Response, status

from jobradar.api.dependencies import DbSession, Renderer, ResumeModel
from jobradar.api.schemas import (
    InterestIn,
    ResumeContentIn,
    ResumeIn,
    ResumeOut,
    ResumeVersionDetailOut,
    ResumeVersionOut,
)
from jobradar.application.generate_resume import generate_resume
from jobradar.application.resumes import (
    ResumePdf,
    base_resume,
    edit_version,
    list_versions,
    read_version,
    version_resume,
)
from jobradar.application.rewrite_interest import rewrite_interest
from jobradar.domain.adaptation import AdaptedResume

router = APIRouter(tags=["resumes"])


class PdfResponse(Response):
    media_type = "application/pdf"


@router.post(
    "/jobs/{job_id}/resume",
    responses={
        status.HTTP_404_NOT_FOUND: {"description": "No such posting"},
        status.HTTP_409_CONFLICT: {
            "description": "There is no profile, neither a job nor a project,"
            " the posting has no description, or a resume for it is being written"
        },
        status.HTTP_502_BAD_GATEWAY: {"description": "The model gave no answer"},
    },
)
def generate_job_resume(
    session: DbSession, model: ResumeModel, job_id: int, body: ResumeIn
) -> ResumeOut:
    """The resume adapted to a posting.

    Returns the latest version in that language if there is one. If not, or with
    `regenerate`, asks the model, which costs money and takes a while. With a
    `note`, the model revises that latest version as the note asks.
    """
    resume = generate_resume(
        session, model, job_id, body.language, body.regenerate, body.note
    )
    return ResumeOut.of(resume)


@router.get("/resume-versions")
def read_resume_versions(
    session: DbSession, job_posting_id: int
) -> list[ResumeVersionOut]:
    """The resumes adapted to a posting, in every language, the newest first.

    No model is called: this is how to know whether there is one.
    """
    versions = list_versions(session, job_posting_id)
    return [ResumeVersionOut.model_validate(version) for version in versions]


@router.get(
    "/resume-versions/base.pdf",
    response_class=PdfResponse,
    responses={status.HTTP_409_CONFLICT: {"description": "There is no profile yet"}},
)
def download_base_resume(session: DbSession, renderer: Renderer) -> PdfResponse:
    """The whole resume, with every fact, in the language of the facts."""
    return _download(base_resume(session, renderer))


@router.get(
    "/resume-versions/{version_id}.pdf",
    response_class=PdfResponse,
    responses={status.HTTP_404_NOT_FOUND: {"description": "No such version"}},
)
def download_resume_version(
    session: DbSession, renderer: Renderer, version_id: int
) -> PdfResponse:
    """A generated resume. No model is called."""
    return _download(version_resume(session, renderer, version_id))


# After the two routes above: "{version_id}" alone also matches "7.pdf" and
# "base.pdf", and the first route that matches is the one that answers.
@router.get(
    "/resume-versions/{version_id}",
    responses={status.HTTP_404_NOT_FOUND: {"description": "No such version"}},
)
def read_resume_version(
    session: DbSession, renderer: Renderer, version_id: int
) -> ResumeVersionDetailOut:
    """A generated resume whole, as it prints, with the facts it came from.

    Its pages are counted by laying it out. No model is called.
    """
    return ResumeVersionDetailOut.of(read_version(session, renderer, version_id))


@router.put(
    "/resume-versions/{version_id}",
    responses={
        status.HTTP_404_NOT_FOUND: {"description": "No such version"},
        status.HTTP_409_CONFLICT: {"description": "It was sent with an application"},
    },
)
def edit_resume_version(
    session: DbSession, renderer: Renderer, version_id: int, body: ResumeContentIn
) -> ResumeVersionDetailOut:
    """Replace what a generated resume says with what the user wrote.

    It stays the same version, marked as edited, and is validated again. A
    bullet with an empty `source_id` is added to the facts of this version, and
    to no other. An `interest` of null leaves the one there is. No model is called.
    One you applied with cannot be edited.
    """
    content = AdaptedResume.model_validate(
        body.model_dump() | {"interest": body.interest or ""}
    )
    keep_interest = body.interest is None
    return ResumeVersionDetailOut.of(
        edit_version(session, renderer, version_id, content, keep_interest)
    )


@router.post(
    "/resume-versions/{version_id}/interest",
    responses={
        status.HTTP_404_NOT_FOUND: {"description": "No such version"},
        status.HTTP_409_CONFLICT: {
            "description": "It was sent with an application, its posting has no"
            " description, or a model is already writing for it"
        },
        status.HTTP_502_BAD_GATEWAY: {"description": "The model gave no answer"},
    },
)
def rewrite_resume_interest(
    session: DbSession,
    model: ResumeModel,
    renderer: Renderer,
    version_id: int,
    body: InterestIn,
) -> ResumeVersionDetailOut:
    """Write again only why the user wants the job, which costs money.

    The rest of the version stays as it is.
    """
    return ResumeVersionDetailOut.of(
        rewrite_interest(session, model, renderer, version_id, body.reason)
    )


def _download(resume: ResumePdf) -> PdfResponse:
    disposition = f'attachment; filename="cv-{resume.language}.pdf"'
    return PdfResponse(resume.content, headers={"Content-Disposition": disposition})
