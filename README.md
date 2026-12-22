# Job Radar

Local aggregator for remote job postings, with per-posting resume tailoring.
It runs entirely on your machine with Docker Compose: no deployment, no auth.

> Work in progress. The design and the block-by-block plan live in
> [IMPLEMENTATION.md](IMPLEMENTATION.md) (in Spanish).

## Requirements

- Docker with Compose v2 (Docker Desktop on Windows and macOS).
- Only to run the app or the checks outside Docker:
  [uv](https://docs.astral.sh/uv/), which installs Python 3.12 by itself if
  needed, and [Node 24](https://nodejs.org/) for the web app.
- Also outside Docker: Pango, which draws the PDFs. On Debian or Ubuntu,
  `apt install libpango-1.0-0 libpangoft2-1.0-0 libharfbuzz-subset0`; on macOS,
  `brew install pango`; on Windows, install [MSYS2](https://www.msys2.org/) and
  then Pango with it, from PowerShell:

  ```powershell
  winget install --id MSYS2.MSYS2 -e
  C:\msys64\usr\bin\bash.exe -lc "pacman -S --noconfirm mingw-w64-x86_64-pango"
  ```

## Run it

```bash
cp .env.example .env
docker compose up -d
```

Open http://localhost:8000. While you have no resume, it starts by asking for
one, in any of three ways:

- **Import a PDF**: a language model copies what your resume says. A scan or a
  photo cannot be read.
- **Tell it in your own words**: write what you have done as it comes, in 30
  words or more, and the model words it as a resume.
- **Fill it in by hand**, with no model.

Either way you review it in six steps before anything is stored. What the model
may not have taken from you is marked, and a job or a project comes with
questions that would make it stronger. The marks cover texts, names,
technologies and numbers, not your contact details, the places or the dates, so
**read it all**: every adapted resume is written from this one. On 2026-12-18
the model took some 15 seconds, and it cost about US$0.05 with Claude Opus 5.5.
**Skip for now** takes you to the postings.

With your resume saved, it asks what you are looking for: words, levels, your
country and regions, and languages. That is a search profile, the filter of the
list. Above the list, **Edit profile** changes all it filters by and
**Add a profile** makes another one. Mark every region you belong to: they are
not deduced from your country.

Press **Check sources** to fetch the postings. Your resume is under **Resume**,
where you can change it whenever you want. **Download PDF** there gives it to you
on A4, with all of it, in the language you wrote it in.

Open a posting and press **Adapt resume** to have that resume adapted to it: a
language model chooses, reorders, rewrites and translates your facts, in the
language you pick. It takes some 20 seconds, and on 2026-12-16 it cost about
US$0.07 with Claude Opus 5.5. Asking again for the same posting and language
returns the same resume at no cost: the posting then offers **Open resume**.
Every call is recorded with its estimated cost, and **Investment** shows what
they add up to, next to how your applications are going.

**Match** compares the technologies that the posting names with those in your
resume, with no model. It does not read years nor spoken languages, and does not
tell what is required from what is a plus.

The resume opens on a screen of its own, next to the posting. Each text is shown
over your original, with the bullets that were left out below, and what changed
since the version before in the same language is marked. You can edit every
text, move or remove bullets and put back one that was left out with **Add**;
**Save** keeps it in the same version, with no model. **Regenerate** asks the
model again: with **What to change** filled in, it revises the latest version
and changes only that (about US$0.065 on 2026-12-17); empty, it writes the
resume again from your facts. Either way the version before stays.

Each adapted resume is checked against your facts, with no model, when it is
written and every time you save it: a number or a named technology your facts
lack is shown next to the text it is in, and so is what is worth a look. Nothing
else is checked, so **read each resume before sending it**. If a technology you
did use is flagged because you wrote it under another name, add that name to
`src/jobradar/domain/tech_vocabulary.toml` and run `docker compose up -d --build`.

Adapting a resume and the two ways of writing the first one with a model need the
key of one provider in `.env`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, and the
model in `LLM_MODEL` as `provider:model`; the default is
`anthropic:claude-opus-5-5`. After setting the key, run `docker compose up -d`
again. Both providers bill for what you use. Everything else works without a key.

What is sent to them:

- To adapt a resume: the posting and your facts, without your name or contact
  details.
- To import a PDF: **all its text, with your name, email and phone**. The screen
  says so before you send it.
- To write it from your own words: what you type there, as you type it.

When you apply to a posting, press **Mark as applied** in it, with the version of
the resume you sent. The posting leaves the list and shows under
**Applications**, even after it closes. Its status, your notes and the date of
each change are in the posting. The resume you sent can no longer be edited, so
that you know what they read; **Regenerate** writes another version.

`docker compose up -d` returns as soon as the containers start. The API needs a
couple of seconds more, because migrations run first: if the page does not load,
try again. Interactive API docs: http://localhost:8000/docs.

If something fails, the reason is in the API's log: `docker compose logs api`.

On every start the `api` container runs `alembic upgrade head` and only then
starts uvicorn. Postgres data lives in the named volume `jobradar_pgdata`:
`docker compose down` keeps it, `docker compose down -v` deletes it.

Both services listen on localhost only: the API on port 8000, Postgres on port 5433.

## Send a posting from LinkedIn

A Chrome extension sends the LinkedIn posting you have open to Job Radar, one at a
time, so that you can adapt your resume to it. It is not in the Chrome Web Store:
you build it and load it yourself, with [Node 24](https://nodejs.org/).

```bash
cd extension
npm ci
npm run build
```

Then, once:

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Press **Load unpacked** and choose the folder `extension/dist`.
3. Pin **Job Radar: send from LinkedIn** from the puzzle icon of the toolbar.

With Job Radar running, open a posting on LinkedIn, on its own page or next to the
results of a search, and press the icon. It shows what it read; **Send to Job
Radar** stores it, and **Open in Job Radar** takes you to it. They are all under
**Sent from LinkedIn**, the last option of the selector above the list. Checking the
sources never closes them: **Remove** takes one out of there, and keeps the resumes
you made for it.

It reads the page only when you press its icon, asks LinkedIn for nothing, and
sends what it read only to `http://127.0.0.1:8000`. LinkedIn changes its pages
without notice: if the extension says it couldn't read something, it needs an
update in `extension/src/read.ts`. After changing or updating the code, build it
again and press the reload button of the extension in `chrome://extensions`.

## Use the API

Everything on the screen works from `curl` too, or from the interactive docs.

```bash
# Fetch every source. Answers when it is done, about 10 seconds later.
curl -X POST localhost:8000/api/sync

# The default profile shows everything but old postings, the ones you dismiss and
# the ones you applied to.
curl "localhost:8000/api/jobs?size=10"

# Your own filters: postings that someone in Ecuador can apply to and mention Python.
# The answer has the id of the profile; here, 2.
curl -X POST localhost:8000/api/search-profiles \
  -H "Content-Type: application/json" \
  -d '{"name": "Mine", "country": "EC", "regions": ["latam", "south_america", "americas"], "include_keywords": ["python"]}'
curl "localhost:8000/api/jobs?profile_id=2"

# A draft of your resume from a PDF, to review. Calls the model; stores nothing.
# Only while you have no resume.
curl -X POST localhost:8000/api/facts/import -F "file=@resume.pdf"

# Your resume as a PDF. Needs a saved profile.
curl -o cv.pdf localhost:8000/api/resume-versions/base.pdf

# Your resume adapted to posting 1, in its language, or in English. The answer
# has the id of the version; here, 3. Calls the model only if there is none yet.
curl -X POST localhost:8000/api/jobs/1/resume \
  -H "Content-Type: application/json" -d '{"language": "en"}'
curl -o cv-en.pdf localhost:8000/api/resume-versions/3.pdf

# The versions of posting 1, the newest first, and one of them whole: its facts,
# what it prints, what the validator found and its pages.
curl "localhost:8000/api/resume-versions?job_posting_id=1"
curl localhost:8000/api/resume-versions/3

# Ask the model to change only that in the latest English version of posting 1.
curl -X POST localhost:8000/api/jobs/1/resume \
  -H "Content-Type: application/json" \
  -d '{"language": "en", "regenerate": true, "note": "Make the headline shorter."}'

# Record that you applied to posting 1 with version 3 of its resume; null if you
# did not record which. The answer has the id of the application; here, 1.
curl -X POST localhost:8000/api/jobs/1/application \
  -H "Content-Type: application/json" \
  -d '{"status": "applied", "resume_version_id": 3, "notes": null}'

# How it is going. It is stored whole: send the three fields.
curl -X PUT localhost:8000/api/applications/1 \
  -H "Content-Type: application/json" \
  -d '{"status": "interview", "resume_version_id": 3, "notes": "Call on Monday"}'
curl localhost:8000/api/applications

# What the model has cost so far, in all and by model. An estimate, in US$.
curl localhost:8000/api/spend

# Hide a posting, and list the hidden ones.
curl -X PATCH localhost:8000/api/jobs/1 \
  -H "Content-Type: application/json" -d '{"status": "dismissed"}'
curl "localhost:8000/api/jobs?status=dismissed"
```

A profile does not deduce your regions from your country: list them all.

## Develop on the host

Run only Postgres in Docker and the API on your machine, with auto-reload:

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

End-to-end tests, with Playwright, are in [e2e/](e2e/README.md). Concurrency and load
tests, with JMeter, are in [perf/](perf/README.md).

Unit tests (`tests/unit/`) need neither the network nor a database.
