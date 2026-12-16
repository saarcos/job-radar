# ---- web: compiles the screen to plain HTML, JS and CSS ----
FROM node:24-slim AS web

WORKDIR /web

# Dependencies only: this layer is rebuilt only when the lockfile changes.
COPY web/package.json web/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci

COPY web ./
RUN npm run build

# ---- builder: resolves and installs everything into /app/.venv ----
FROM python:3.12-slim AS builder

COPY --from=ghcr.io/astral-sh/uv:0.11.13 /uv /bin/uv

# Precompile .pyc for faster startup; copy (not hardlink) out of the cache
# mount; always use this image's Python so .venv works in the runtime stage.
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0

WORKDIR /app

# Dependencies only: this layer is rebuilt only when the lockfile changes.
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-install-project

# The project itself, as a regular (non-editable) install, so the runtime
# stage needs .venv but not src/. README.md is required by the build backend.
COPY README.md ./
COPY src ./src
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --locked --no-dev --no-editable

# ---- runtime: only what is needed to migrate and serve ----
FROM python:3.12-slim

# What WeasyPrint draws PDFs with. The fonts of the resume are in the package.
RUN apt-get update \
    && apt-get install -y --no-install-recommends \
        libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0 \
    && rm -rf /var/lib/apt/lists/*

RUN useradd --system app

WORKDIR /app

# Owned by root: the app user can run the code but not modify it.
COPY --from=builder /app/.venv /app/.venv
COPY alembic.ini ./
COPY migrations ./migrations
COPY --chmod=755 entrypoint.sh ./
# Where api/main.py looks for it. Node itself stays in the web stage.
COPY --from=web /web/dist ./web/dist

# XDG_CACHE_HOME: the app user has no home, and Fontconfig, which WeasyPrint
# uses, logs an error on every PDF without a writable cache.
ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONUNBUFFERED=1 \
    XDG_CACHE_HOME=/tmp/cache

USER app
EXPOSE 8000
ENTRYPOINT ["/app/entrypoint.sh"]
