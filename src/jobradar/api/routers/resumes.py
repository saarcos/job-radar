"""The resumes made from the user's facts."""

from fastapi import APIRouter, Response, status

from jobradar.api.dependencies import DbSession, Model, Renderer
from jobradar.api.schemas import ResumeIn, ResumeOut
from jobradar.application.generate_resume import generate_resume
from jobradar.application.resumes import ResumePdf, base_resume, version_resume

router = APIRouter(tags=["resumes"])


class PdfResponse(Response):
    media_type = "application/pdf"


@router.post(
    "/jobs/{job_id}/resume",
    responses={
        status.HTTP_404_NOT_FOUND: {"description": "No such posting"},
        status.HTTP_409_CONFLICT: {
            "description": "There is no profile, or the posting has no description"
        },
        status.HTTP_502_BAD_GATEWAY: {"description": "The model gave no answer"},
    },
)
def generate_job_resume(
    session: DbSession, model: Model, job_id: int, body: ResumeIn
) -> ResumeOut:
    """The resume adapted to a posting.

    Returns the latest version in that language if there is one. If not, or with
    `regenerate`, asks the model, which costs money and takes a while.
    """
    resume = generate_resume(session, model, job_id, body.language, body.regenerate)
    return ResumeOut.of(resume)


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


def _download(resume: ResumePdf) -> PdfResponse:
    disposition = f'attachment; filename="cv-{resume.language}.pdf"'
    return PdfResponse(resume.content, headers={"Content-Disposition": disposition})
