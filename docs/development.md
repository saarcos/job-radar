# Work on Job Radar

How to run it without Docker and check a change. The design and the block-by-block plan
are in [IMPLEMENTATION.md](../IMPLEMENTATION.md), in Spanish, and what comes next is in
[NEXT.md](../NEXT.md).

## Requirements

- Docker with Compose v2 (Docker Desktop on Windows and macOS), for the database.
- [uv](https://docs.astral.sh/uv/), which installs Python 3.12 by itself if needed, and
  [Node 24](https://nodejs.org/) for the web app.
- Pango, which draws the PDFs. On Debian or Ubuntu,
  `apt install libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0`; on macOS,
  `brew install pango`; on Windows, install [MSYS2](https://www.msys2.org/) and
  then Pango with it, from PowerShell:

  ```powershell
  winget install --id MSYS2.MSYS2 -e
  C:\msys64\usr\bin\bash.exe -lc "pacman -S --noconfirm mingw-w64-x86_64-pango"
  ```

## Run it on the host

With a `.env`, copied from `.env.example`, run only Postgres in Docker and the API on
your machine, with auto-reload:

```bash
docker compose up -d db
uv sync
uv run alembic upgrade head
uv run uvicorn jobradar.api.main:app --reload
```

On the host the app uses the `DATABASE_URL` from `.env` (`localhost:5433`);
inside Docker, `docker-compose.yml` overrides it with `db:5432`. If the `api`
container is running it already holds port 8000, so stop it first with
`docker compose stop api`.

The web app has its own server, which reloads as you edit and sends `/api` to
port 8000. With the API running, in Docker or on the host:

```bash
cd web
npm ci
npm run dev    # http://localhost:5173
```

Its types are generated from the API. After changing a route or a schema, run
`npm run gen:api` in `web/` and commit both files it writes.

## Checks

```bash
uv run ruff check .
uv run ruff format --check .
uv run mypy
uv run pytest

cd web
npm run typecheck
npm run lint
npm test
npm run build
```

The same four commands check the extension, in `extension/`.

End-to-end tests, with Playwright, are in [e2e/](../e2e/README.md). Concurrency and load
tests, with JMeter, are in [perf/](../perf/README.md).

Unit tests (`tests/unit/`) need neither the network nor a database.
