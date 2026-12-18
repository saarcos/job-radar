from pathlib import Path

from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from jobradar.api.routers import (
    applications,
    facts,
    health,
    jobs,
    resumes,
    search_profiles,
    sync,
)
from jobradar.application.errors import (
    ConflictError,
    InvalidProfileError,
    NotFoundError,
)
from jobradar.ports.llm import LLMError

app = FastAPI(title="Job Radar")

# Every router is mounted under /api here, so routers only declare their own paths.
app.include_router(health.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(sync.router, prefix="/api")
app.include_router(search_profiles.router, prefix="/api")
app.include_router(facts.router, prefix="/api")
app.include_router(resumes.router, prefix="/api")
app.include_router(applications.router, prefix="/api")


# Here and not in each router: use cases raise these and know nothing of HTTP.
@app.exception_handler(NotFoundError)
def not_found(request: Request, error: NotFoundError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_404_NOT_FOUND)


@app.exception_handler(ConflictError)
def conflict(request: Request, error: ConflictError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_409_CONFLICT)


@app.exception_handler(InvalidProfileError)
def invalid_profile(request: Request, error: InvalidProfileError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_422_UNPROCESSABLE_CONTENT)


@app.exception_handler(LLMError)
def no_answer_from_the_model(request: Request, error: LLMError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_502_BAD_GATEWAY)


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
