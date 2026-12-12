from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse

from jobradar.api.routers import health, jobs, sync
from jobradar.application.errors import ConflictError, NotFoundError

app = FastAPI(title="Job Radar")

# Every router is mounted under /api here, so routers only declare their own paths.
app.include_router(health.router, prefix="/api")
app.include_router(jobs.router, prefix="/api")
app.include_router(sync.router, prefix="/api")


# Here and not in each router: use cases raise these and know nothing of HTTP.
@app.exception_handler(NotFoundError)
def not_found(request: Request, error: NotFoundError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_404_NOT_FOUND)


@app.exception_handler(ConflictError)
def conflict(request: Request, error: ConflictError) -> JSONResponse:
    return JSONResponse({"detail": str(error)}, status.HTTP_409_CONFLICT)
