import logging
from collections.abc import Callable
from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from sqlalchemy.exc import OperationalError

from jobradar.api.routers import (
    applications,
    facts,
    health,
    jobs,
    model,
    resumes,
    search_profiles,
    sources,
    spend,
    sync,
)
from jobradar.application.errors import (
    ConflictError,
    InvalidProfileError,
    NotFoundError,
    UnusableInputError,
)
from jobradar.ports.llm import LLMError

logger = logging.getLogger(__name__)

app = FastAPI(title="Job Radar")

# Every router is mounted under /api here, so routers only declare their own paths.
app.include_router(health.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(sync.router, prefix="/api")
app.include_router(search_profiles.router, prefix="/api")
app.include_router(sources.router, prefix="/api")
app.include_router(facts.router, prefix="/api")
app.include_router(resumes.router, prefix="/api")
app.include_router(applications.router, prefix="/api")
app.include_router(model.router, prefix="/api")
app.include_router(spend.router, prefix="/api")


# Here and not in each router: use cases raise these and know nothing of HTTP.
# Their message is the answer's detail, and their code, if they have one, its
# code: what the screen tells apart.
STATUS_OF: dict[type[Exception], int] = {
    NotFoundError: status.HTTP_404_NOT_FOUND,
    ConflictError: status.HTTP_409_CONFLICT,
    InvalidProfileError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    UnusableInputError: status.HTTP_422_UNPROCESSABLE_CONTENT,
    LLMError: status.HTTP_502_BAD_GATEWAY,
}


def log_failure(
    request: Request, reason: object, cause: BaseException | None = None
) -> None:
    """Log why a request failed: uvicorn's own line has only the status code.

    Args:
        cause: What the error came from, if anything; its traceback is logged.
    """
    # A warning, as nothing below that is shown: the app sets up no logging.
    logger.warning(
        "%s %s: %s", request.method, request.url.path, reason, exc_info=cause
    )


def answers(status_code: int) -> Callable[[Request, Exception], JSONResponse]:
    def handler(request: Request, error: Exception) -> JSONResponse:
        log_failure(request, error, error.__cause__)
        code = getattr(error, "code", None)
        body = {"detail": str(error)} | ({"code": code} if code else {})
        return JSONResponse(body, status_code)

    return handler


for error_class, status_code in STATUS_OF.items():
    app.add_exception_handler(error_class, answers(status_code))


@app.exception_handler(RequestValidationError)
async def malformed(request: Request, error: RequestValidationError) -> Response:
    # Where and what, not the value that was sent: it can be the user's data.
    problems = (
        f"{'.'.join(map(str, problem['loc']))}: {problem['msg']}"
        for problem in error.errors()
    )
    log_failure(request, "; ".join(problems))
    return await request_validation_exception_handler(request, error)


@app.exception_handler(OperationalError)
def database_unavailable(request: Request, error: OperationalError) -> JSONResponse:
    # The driver's error: SQLAlchemy's adds the query with the user's data.
    log_failure(request, error.orig)
    return JSONResponse(
        {"detail": "the database is not available; the reason is in the API's log"},
        status.HTTP_503_SERVICE_UNAVAILABLE,
    )


# Any other error is a bug. Starlette raises it again after answering, so
# uvicorn logs its traceback: logging it here would show it twice.
@app.exception_handler(Exception)
def bug(request: Request, error: Exception) -> JSONResponse:
    return JSONResponse(
        {"detail": "something broke in the API; the detail is in its log"},
        status.HTTP_500_INTERNAL_SERVER_ERROR,
    )


def serve_web(app: FastAPI, dist: Path) -> None:
    """Serve the compiled screen, if there is one, next to the API.

    Any address that is neither the API's nor a file gets index.html: those
    like /jobs/665 exist only in the browser, where React Router reads them.

    Args:
        dist: What `npm run build` leaves in web/. In the Docker image it is
            always there; on the host usually not, because Vite serves the
            screen and sends /api here.
    """
    if dist.is_dir():
        app.frontend("/", directory=dist, fallback="index.html")


# Relative to where uvicorn starts: the root of the repo, or /app in the image.
serve_web(app, Path("web/dist"))
