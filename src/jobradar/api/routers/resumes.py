"""The resumes made from the user's facts."""

from fastapi import APIRouter, Response, status

from jobradar.api.dependencies import DbSession, Renderer
from jobradar.application.resumes import base_resume

router = APIRouter(tags=["resumes"])


class PdfResponse(Response):
    media_type = "application/pdf"


@router.get(
    "/resume-versions/base.pdf",
    response_class=PdfResponse,
    responses={status.HTTP_409_CONFLICT: {"description": "There is no profile yet"}},
)
def download_base_resume(session: DbSession, renderer: Renderer) -> PdfResponse:
    """The whole resume, with every fact, in the language of the facts."""
    resume = base_resume(session, renderer)
    disposition = f'attachment; filename="cv-{resume.language}.pdf"'
    return PdfResponse(resume.content, headers={"Content-Disposition": disposition})
