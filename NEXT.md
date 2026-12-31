# NEXT

## Status

**B1 · Skeleton — done.** uv project, multi-stage Docker image, compose with
`db` + `api`, migrations on container start, settings via pydantic-settings,
`GET /api/health` (it checks the database) with unit tests, ruff/mypy/pytest
configured.

**B2 · CI and branch protection — done.** `.github/workflows/ci.yml` runs on
every PR and on push to `main`: job `backend`, with Postgres 16 as a service,
runs `uv sync --locked`, ruff check, ruff format --check, mypy,
`alembic upgrade head` and pytest. A ruleset on `main`, with an empty bypass
list (it applies to admins too), requires a PR and the `backend` check with
the branch up to date, and blocks force pushes and deletion. Dependabot
alerts are on, and the dependency graph reads `uv.lock`.

**B3 · Pure domain — done.** `domain/normalize.py` (`company()`, `title()`,
`canonical_key()`), `domain/html_text.py` (`to_markdown()`) and
`domain/language.py` (`detect()`), unit-tested against real responses trimmed
to a few postings (`tests/fixtures/wwr_sample.xml`, five since B6, and
`tests/fixtures/getonboard_sample.json`). `html2text` is a runtime
dependency. The rules that changed from v1 are listed under B3 in
`IMPLEMENTATION.md`. A known failure is marked `xfail(strict=True)` (B6 turned
the other one into a passing test): if it starts passing, the run turns red,
so remove its marker in the same change.

**B4 · Postings schema — done.** The six tables of §2.1 are created by
`migrations/versions/001_job_offers_schema.py`, generated from the models in
`adapters/persistence/models/` (one module per table; classes end in `Row` so
they do not clash with the future `domain/entities.py`) and reviewed by hand.
The same migration seeds the three sources and the default search profile.
The conventions (CHECK instead of enums, server defaults, identity keys,
constraint names) are listed under §2.1 in `IMPLEMENTATION.md`. CI runs
`alembic check` after the upgrade. `tests/integration/test_migrations.py` runs
the upgrade/downgrade round trip and checks the seed on a throwaway database
(`TEST_DATABASE_URL`), and compares the constraint and index definitions of
the migrated database with those of one built by `create_all()`.

**B5 · Get on Board — done.** The `JobSource` protocol
(`ports/job_source.py`), `RawJob` and `JobData` (`domain/entities.py`), and
`adapters/sources/getonboard.py`, which fetches three categories and maps each
posting. Migration 002 adds `remote_modality`, `seniority_hint` and
`applications_count` to `job_postings`. The rules that came from real responses
are listed under B5 in `IMPLEMENTATION.md`. Tests now mirror `src/`, with the
shared fixtures in `tests/conftest.py`, and `tests/unit/conftest.py` fails any
unit test that opens a connection outside loopback.

**B6 · We Work Remotely — done.** `adapters/sources/weworkremotely.py` reads
the four category feeds with `ElementTree` and maps each posting, and
`adapters/sources/__init__.py` lists both adapters in `SOURCES`, typed with the
port so mypy checks each one. Remotive was evaluated and left out of v1
(`IMPLEMENTATION.md` §1). Migration 003 adds `expires_at` to `job_postings`
and `job_posting_sources` and turns Remotive off. `detect()` returns None when
no stopword list clearly dominates. The rules that came from the real feeds are
listed under B6 in `IMPLEMENTATION.md`. A real `fetch()` on 2026-11-14 brought
184 postings (133, 12, 10 and 29 per feed) and mapped all of them.

**B7 · Sync pipeline — done.** `application/sync_jobs.py` runs each enabled
source, records its run, merges postings by `sources.priority`
(`domain/merge.py`), stores postings and sightings
(`adapters/persistence/repositories/`), and closes what no source lists
anymore, in one transaction after the fetches. Three changes to the design,
all in `IMPLEMENTATION.md` §5: the 50% cut counts only sightings of open
postings, postings left without sightings (renamed by their source) are
closed, and `sync()` returns a summary per source instead of the warning. A
run is `ok` only in the transaction that stores its sightings. Seven real
syncs on 2026-12-11 against the dev database: 1148 postings (444 Get on
Board, 732 WWR), a second run with nothing new or closed, and each closing
rule seen at work with real data.

**B8 · Prefilter — done.** `domain/prefilter.py` (`matches()` and `reasons()`,
pure, with `now` passed in) runs eight rules over a `StoredPosting` and a
`SearchProfile` (`domain/entities.py`). `domain/region.py` holds the region
vocabulary and `Eligibility`, which each adapter maps from its source's own
fields (Get on Board now expands `location_tenants` and `location_regions`).
Migration 004 stores eligibility on `job_postings`, adds `country`, `regions`
and `seniority_levels` to `search_profiles`, and turns the seeded profile into
a neutral `All postings`: the repo is for anyone who clones it, and each
user's filters live in their own database. The changes to the plan are under
B8 in `IMPLEMENTATION.md`. On 2026-12-11, with the author's profile, 85.7% of
1153 open postings were discarded, and none of 50 reviewed by hand was one
they would apply to.

**B9 · Read API — done.** `GET /api/jobs` (a profile's postings, paginated),
`GET` and `PATCH /api/jobs/{id}`, `POST /api/sync`, `GET /api/sync/runs` and
the CRUD of `/api/search-profiles`, with no migration. Use cases live in
`application/` and commit by themselves; they raise the classes of
`application/errors.py`, which `api/main.py` turns into 404, 409 and 422.
`api/schemas.py` holds every body the API receives and returns, except the
sync summary. What was decided on the way is under B9 in `IMPLEMENTATION.md`:
`matches()` stops at the first failing rule (2 s to 0.4 s per page), one sync
at a time through an advisory lock, and always exactly one default profile.
Checked on 2026-12-12 with `curl` against the container, real syncs included.

**B10 · Postings screen — done.** `web/` (Vite, React, TypeScript, TanStack
Query, react-router, Tailwind), built into the Docker image and served by the
API at http://localhost:8000. It lists a profile's postings by status, opens
one next to the list, marks it as seen, dismisses it with undo, and runs a
sync. The types come from the API's own contract, and the `frontend` job fails
if they are out of date. What was decided on the way is under B10 in
`IMPLEMENTATION.md`. Checked on 2026-12-12 in a browser against the container:
the whole flow, a real sync with a second one refused, and a dismissal with
the API stopped.

**B11 · Facts schema — done.** The nine tables of §2.2 in `IMPLEMENTATION.md`,
still empty: migration 005 creates the eight that hold the user's facts, and
006 `resume_versions` and the foreign key `applications.resume_version_id`
lacked since B4. What changed from the design is under B11 in
`IMPLEMENTATION.md`: technologies belong to a job or project, not to a bullet;
generating a resume again adds a version, each with a copy of its facts; and
skill categories are free text. Checked on 2026-12-12: going down from 006 to
004 leaves the schema as it was, and the dev database migrated with its 1180
postings.

**B12 · Facts CRUD — done.** `GET /api/facts` returns the whole `FactsBundle`
(`domain/facts.py`), and 18 more endpoints write it, with no migration. Each
thing the user edits as one is saved as one: the profile, all the skills, or a
job with its bullets. Jobs, projects, education and certifications share four
functions in `application/facts.py`, and a `Section` says what changes from one
to another. Months are `"2023-07"` everywhere but in Postgres
(`models/month.py`). What was decided on the way is under B12 in
`IMPLEMENTATION.md`. Checked on 2026-12-13 with `curl` against a server on a
throwaway database.

**B13 · Facts editor — done.** `/resume` lists the parts of the resume and
opens one form at a time, each at its own address. `FactForm`
(`components/form/`) holds what all six share: the draft, saving it whole, the
errors next to their fields and the question before leaving. `ItemForm`
(`pages/facts/`) adds what the four lists need: create, open by id and delete.
Skills are edited by group, and arrows move things instead of dragging them.
What was decided on the way is under B13 in `IMPLEMENTATION.md`. Checked on
2026-12-13 in Chrome, with made-up data and a throwaway database: a whole resume
written with the keyboard, a save with the API stopped, and a list that had
changed somewhere else.

**B14 · Render — done.** `GET /api/resume-versions/base.pdf` prints every fact
on A4, and `/resume` has a **Download PDF** link once there is a profile.
`ResumeRenderer` (`ports/renderer.py`) takes a `FactsBundle` and a language;
`adapters/render/` implements it with Jinja2, WeasyPrint and the fonts it
bundles. WeasyPrint needs Pango: the Dockerfile and CI install it, and
`docs/development.md` says how on the host. What was decided on the way is under B14 in
`IMPLEMENTATION.md`. Checked on 2026-12-15 with made-up data, in the built
image and a throwaway database: one page, the bundled fonts, and 409 without a
profile.

**B15 · LLM port — done.** `LLMClient` (`ports/llm.py`) asks a model once and
gets back an instance of a Pydantic class, or raises `LLMError`.
`adapters/llm/` implements it for Anthropic and for OpenAI, `FakeLLMClient`
(`tests/fakes.py`) stands in for both, and `LLM_MODEL` picks the model as
`provider:model`. What was decided on the way is in §4.2 of
`IMPLEMENTATION.md`. On 2026-12-16 the Anthropic adapter made one real call to
`claude-opus-5-5`. **The OpenAI adapter has never called the real API**: there
was no key, and it is tested against made-up HTTP responses only.

**B17 · Adaptation — done.** `POST /api/jobs/{id}/resume` adapts the facts to a
posting with the model of `LLM_MODEL`, and `GET /api/resume-versions/{id}.pdf`
prints the result; the posting's screen has **Get resume**, **Regenerate** and
the download. The model answers an `AdaptedResume` (`domain/adaptation.py`),
and `adapt()` puts it over the facts: every job stays, projects are the chosen
ones, every skill is printed with the highlighted ones first, and free text is
translated. The prompt is in `application/resume_prompt.py`, with its
`PROMPT_VERSION`. Every attempt of a model is recorded in `llm_calls`
(migration 007) with its cost from `genai-prices`, failed ones too. What was
decided on the way is under B17 in `IMPLEMENTATION.md`. Checked on 2026-12-16
against the dev database: a real resume for a GitLab posting (US$0.067), and a
posting with planted instructions, none of which the model followed.

**B18 · Validator — done.** Every generated resume goes through `validate()`
(`domain/validation.py`), deterministic and with no model. It reads the numbers
(`domain/numbers.py`, number words included), the named technologies
(`domain/tech_vocabulary.toml`) and the levels in each text the model wrote
(headline, summary, bullets and translations) and looks for them in the facts.
Only what would print something the facts do not say blocks; what `adapt()`
leaves out is a warning. The report is stored in `validation_json` when the
resume is generated, `POST /api/jobs/{id}/resume` returns it as `validation`,
and the posting's screen lists it; a block never stops the download. What was
decided on the way is under B18 in `IMPLEMENTATION.md`. Checked on 2026-12-16,
with no model call, over the two real versions from B17: no issues, after
reading 6 technologies and 2 numbers, all of them in the facts.

**B19 · Adaptation screen — done.** Each adapted resume has its own screen,
`/resume-versions/:id`, with the posting beside it; the posting's pane opens it
(**Open resume**) or asks for one (**Get resume**). Every text shows its
original, the bullets left out are listed with **Add**, each issue is next to
what it is about, and what changed since the version before in the same
language is marked. The texts are edited by hand and saved in the same version
(`PUT /api/resume-versions/{id}`), which validates them again; **Regenerate**
takes an optional note, and with one the model revises the latest version
from the facts it was written from (`PROMPT_VERSION` 3). `printed()`
(`domain/adaptation.py`) gives what `adapt()` prints, so the screen repeats no
printing rule, and `ResumeRenderer.pages()` counts the pages on every read.
`DraftForm` holds what every edit form shares, and `FactForm` wraps it. What
was decided on the way is under B19 in `IMPLEMENTATION.md`. Checked on
2026-12-17 against the dev database: a hand edit saved, validated and
downloaded (then restored), and a note that asked for a shorter headline
(US$0.065) changed the headline and nothing else.

**B20 · Applications — done.** A posting is marked as applied in its own pane,
with the resume that was sent, a status and notes
(`POST /api/jobs/{id}/application`, then `PUT` and `DELETE` on
`/api/applications/{id}`). It leaves the list and shows in `/applications`
(`GET /api/applications`), which no search profile filters and which keeps the
closed ones. Every status goes into `application_status_changes` (migration 008)
with its date; `store_application()` is the only thing that writes one. A resume
that was sent cannot be edited (409, and `sent` in the version), only generated
again. In the prefilter, `applied` is now a rule of its own: inside `status`, a
dismissed posting with an application came back in the Dismissed tab. What was
decided on the way is under B20 in `IMPLEMENTATION.md`. Checked on 2026-12-18 in
the browser, against a copy of the dev database, with no model call.

**Errors that leave a trace — done.** Not a block of the plan: a fix between B20
and B16. `api/main.py` still turns every error into its status code for all the
routers, now from one table, `STATUS_OF`, and logs the reason of each one, with
the original cause when the model fails. A malformed body logs its fields, not
their values. A database that is not available is a 503 that says so, and a bug
answers a `detail` that points to the API's log, where its traceback is. Details
under "Los errores" in §8 of `IMPLEMENTATION.md`. Checked on 2026-12-18 under
uvicorn and in the browser, against a copy of the dev database that was broken
and then dropped, with no model call.

**B16 · Onboarding with import — done.** Whoever enters with no resume starts at
`/welcome`, with three ways in: a PDF, free text that the model words, or by
hand. All three end in the same six-step review, stored in one commit at the end
(`POST /api/facts/import`, `/import/text` and `/import/confirm`; no migration).
Each answer is compared with what it came from, and what does not match is
marked but never blocks. A posting no longer lets the user reach an error: it
links to what their resume is missing, or says which key to set
(`GET /api/model`). §7.4 of `IMPLEMENTATION.md` has the rules, and B16 what was
decided on the way. Checked on 2026-12-18 in the browser, on a copy of the dev
database, with three real calls on made-up resumes (US$0.141 in all): a
one-column PDF printed by Chrome, a two-column one with instructions planted in
it, and a text written in a hurry. The model made up nothing and did not follow
the instructions. The checks did raise false alarms on the text ("ingles",
"veinte mil", "postgre"), and fixing them changed how `numbers_in()` reads
thousands, also for the validator of B18.

**B23 · Search-profile editor — done.** **Edit profile** and **Add a profile**
open a form next to the postings (`/searches/:id`, `/searches/new`), so saving
shows its effect on the list. With the resume stored, the welcome asks what the
user is looking for and creates the profile the app opens with; `All postings`
stays, and the step is skipped if a profile already filters something.
`seniority_levels` is a closed list, checked by the API, and a posting with a
level that is not in it is shown to everyone. `GET /api/sources` lists the
enabled sources. No migration. §6 and §7.4 of `IMPLEMENTATION.md` have the rules,
and B23 what was decided on the way. Checked on 2026-12-18 in the browser, on a
copy of the dev database and with no model key.

**B22 · Spend — done.** `GET /api/spend` adds up `llm_calls`, in all and by model,
and `/investment` shows the total, the generations, what each one took and how
the applications are going. Amounts travel as text. A failed call is part of the
cost but is not a generation, and one with no known price is counted apart: then
there is no average. No migration. Checked on 2026-12-19 in the browser, on a
copy of the dev database and with no model key.

**B24 · Redesign — done**, with B32 as its last screen. Design G: a night office
where one machine writes the application and another rejects it. Its colors and its
type are the tokens of `index.css`. `GET /api/jobs/{id}` also sends the match (the
technologies the posting names, on file or not) and what the posting has cost. No
migration. B24 in `IMPLEMENTATION.md` has what was decided. Checked on 2026-12-19 in
the browser, on a copy of the dev database and with no model key.

**B25 · The welcome, in the office — done.** Whoever starts with no resume ends with
it and their first search stored, guided by their terminal, in the office of
Postings. The six steps of the review are sheets, each stamped before the next, and
leaving with something unsaved is asked on a sheet that says what would be lost. The
words of the search are picked: `GET /api/search-profiles/suggestions` offers the
titles of the resume, the roles of `role_words.toml` and the technologies, and
`POST /api/search-profiles/preview` counts what a draft would show, with the filter
of the list. **Edit profile** uses the same picker, with nothing marked. The filter
looks for every word of a profile in one expression: 20 words cost 0.87 s instead
of 3.7. The shared fields change only inside the office (`office:` variant). No
migration. §6, §7.4 and §8 of `IMPLEMENTATION.md` have the rules, and B25 what was
decided. Checked on 2026-12-20 in the browser, on two copies of the dev database and
with a fake model.

**B26 · Postings from LinkedIn, sent by hand — done.** An unpacked Chrome extension,
in `extension/`, reads the posting that is open on LinkedIn and sends it to
`POST /api/jobs/linkedin`. They have a list of their own, **Sent from LinkedIn**
(`/?handpicked=1`), and **Remove** takes one out of it without deleting the posting.
Migration 009 adds the source `linkedin`, disabled: no sync asks it for anything nor
closes what came from it. CI has a third job, `extension`. B26 in
`IMPLEMENTATION.md` has what was decided. Checked on 2026-12-21 with the built
extension in a Chromium of its own, on a copy of the dev database.

**B27 · The resume and the adapted resume, in the office at night — done.** `/resume`
and `/resume-versions/:id` are on paper, with the pieces they
share with the welcome in `web/src/components/office/`. Each issue of the validator
is listed above with a link to its field, and `Issue` also has `found` (the word it is
about) and `elsewhere` (the facts say it, but of something else). The terminal offers
four instructions for **What to change**. No migration. B27 in `IMPLEMENTATION.md`
has what was decided. Checked on 2026-12-21 in the browser, on a copy of the dev
database and with a fake model.

**B30 · Postings with nothing open — done.** The big terminal of Resume
(`BigTerminal`) waits on the empty desk, as large as the room lets it be. Its link
takes the focus to the first posting without opening it, and is not there when the
list is empty or could not be read. No migration. B30 in `IMPLEMENTATION.md` has what
was decided. Checked on 2026-12-21 in the browser, on a copy of the dev database and
with no model key. B28 and B29 are the test blocks, on their own.

**B28 · Concurrency and load, with JMeter — done.** `testbed/` runs the app with a fake
model and fake sources, and `perf/` has the JMeter plans. Two resumes for a posting at
once no longer pay twice: the second is a 409, with an advisory lock, and three other
pairs of requests that answered a 500 are a 409 too. The list of postings takes some 40%
less. No migration. `perf/results.md` has the numbers, and B28 in `IMPLEMENTATION.md`
what was decided.

**B31 · Investment, on paper — done.** The receipt has the total, a card with a stamp
for each generation, and how the applications are going. Next to it, what each model
has cost, and what the same calls would have cost on a larger one: `larger_model` in
`GET /api/spend`. No migration. B31 in `IMPLEMENTATION.md` has what was decided.
Checked on 2026-12-21 in the browser, on a copy of the dev database and with no model
key.

**B32 · Applications, in a folder — done.** Three tabs, `Waiting`, `Answered` and
`Ignored`, with a sheet for each application that wears with the days. Next to them,
the evaluator stamps what it has not read, and the terminal counts what was sent.
With it every screen is in the office, so the first theme is gone, and with it
`data-theme`, the `relay:` variant and `Radar`. Web only. B32 in `IMPLEMENTATION.md`
has what was decided. Checked on 2026-12-22 in the browser, on a copy of the dev
database with made-up applications and with no model key.

**B29 · End-to-end tests, with Playwright — done.** `e2e/` has six tests that use the app
in a real Chromium, against the testbed of B28, and CI runs them on every PR, in the job
`e2e`. They found that a posting opened just before going to **Seen** could be missing
there: fixed. B29 in `IMPLEMENTATION.md` has what was decided. Each one passed 20 times on
2026-12-22, with no failure.

**B21 · README — done.** `README.md` is a cover: an ad, what it does, how to run it, four
screenshots and the design decisions with their price. The manual moved to `docs/usage.md`
and what a developer needs to `docs/development.md`. The code has the MIT license. Checked
on 2026-12-22: a clean clone starts with only the commands of the README, with no key, and
16 of the 17 API commands of the manual work on the testbed. Importing a PDF was not
tried: it pays for a call. B21 in `IMPLEMENTATION.md` has what was decided.

**B34 · Real place and years — done.** The list says whether a posting seems to take
the user's country (`Open to you`, `Maybe only` or `Says no`) and how many years of
experience it asks for, and the posting has those sentences highlighted. It is read from the
description with rules, in `domain/places.py` and `domain/years.py`, with no model.
The likeliest to take the user go first. No migration. B34 in `IMPLEMENTATION.md` has what
was decided, the errors found by hand and the times. Checked on 2026-12-24 in the
browser, on a copy of the dev database and with no model key.

**B35 · Models on your own computer — done.** `ollama:qwen3.5:9b` is a model like any
other: `adapters/llm/ollama_client.py` asks it through Ollama, with no key and for free.
`LLM_MODEL_RESUME` and `LLM_MODEL_IMPORT` give a task a model of its own, `GET /api/model`
answers with the one of each, and the screens say when nothing leaves the computer. No
migration. B35 in `IMPLEMENTATION.md` has what was decided. Checked on 2026-12-25 in the
browser with a real `qwen3.5:9b`, on a throwaway database with a made-up resume.

**B36 · The country, read from the data — done.** `Headquarters: Remote - US` says no
instead of maybe: that line is the location of the job, not of the company. Only a line where
"Remote" stands alone, or a text that considers other locations, stays at `Maybe only`. It is
a rule in `domain/places.py`, with no model and no migration. On 2026-12-25, of 178 postings
for a profile of Ecuador, those that say no went from 22 to 136, and no application form of
their employers contradicts it. B36 in `IMPLEMENTATION.md` has the evidence.

**B37 · A summary of a posting — done.** **Summarize**, over the original text, has a model
say what the work is, what it asks for and the terms that could put the user off.
`LLM_MODEL_SUMMARY` picks the model. The summary is stored with the digest of the text it was
made from, so it is paid for once and goes when the text changes. Each call to a model now
records its task, and `Investment` adds up by task: the average is only that of resumes.
Migrations 010 and 011. B37 in `IMPLEMENTATION.md` has what was decided and how well each
model reads. Checked on 2026-12-26 in the browser, on throwaway copies: with the fake model,
with a real `qwen3.5:9b`, with Ollama out of reach and with no key.

**B38 · The adapted resume, by hand — done.** Its jobs and projects are put in another order,
left out and put back, and bullets are added, with no model. The stored content now decides
which jobs are printed and in what order (`with_jobs()` keeps that from the model), and
migration 012 writes in the old versions the order they already printed. An added bullet goes
into the facts of its version, marked `added`, and not into the user's
(`domain/editing.py`). B38 in `IMPLEMENTATION.md` has what was decided. Checked on 2026-12-26
in the browser, on a throwaway copy and with the fake model.

**B39 · Why them — done.** An adapted resume comes with the answer to "Why are you interested in
working at this company?", in its field `interest`: edited and saved with it, checked, locked
once it is sent, and never printed. **Copy why them** is on the posting too. **Write only this
again** has the model rewrite just that, from the reason of the user if they give one
(`application/rewrite_interest.py`), as a task of its own in `Investment`. Migrations 013 and
014. B39 in `IMPLEMENTATION.md` has what was decided and what it cost. Checked on 2026-12-26 in
the browser, on a throwaway copy and with the fake model. The resume was
written once with a real one, and why them alone twice: with a reason of the user and without.

**B40 · Himalayas, instead of We Work Remotely — done.** We Work Remotely charges to apply to
most of its postings, so migration 016 turns it off: its adapter stays, and so do the postings
with a resume. `adapters/sources/himalayas.py` reads Himalayas, where applying is free, for the
country of the default profile (migration 015). B40 in `IMPLEMENTATION.md` has what was decided
and what was measured. Checked on 2026-12-26 with real syncs, on a throwaway copy.

**B41 · The job pages of companies — done.** `adapters/sources/greenhouse.py` and `ashby.py`
read those of the companies in `companies.toml`, with what they share in `company_boards.py`
(migration 017). The tab Abroad has what hires elsewhere
and says that it helps with the visa or the move (`domain/moving.py`). B41 in
`IMPLEMENTATION.md` has what was decided and what was measured. Checked on 2026-12-28 with
real syncs, on a throwaway copy.

**B42 · Weak — done.** A tab with what the user would only start in: postings in the fields that
the profile names, or with too few of the technologies in the resume, unless they take
beginners (`domain/weak_match.py`, `domain/level.py`, migration 018). Both rules belong to each
profile and are off by default; the welcome asks for them too, and the empty tab leads to them.
B42 in `IMPLEMENTATION.md` has what was decided and what was measured. Checked on 2026-12-29 in the browser, on a throwaway copy, and by reading the real
postings.

**B43 · Filter by source — done.** A list next to the profile leaves only the postings of one
source. The screen does it, with no request: every posting comes with its sources
(`filters.ts`). The column of the list is on paper, with an evaluator of its own
(`ListEvaluator.tsx`). B43 in `IMPLEMENTATION.md` has what was decided.

## Next

**B33, many applications marked as ghosted at
once**, those with 65 days or more. It needs the author's drawing and an endpoint of its own:
`PUT /api/applications/{id}` replaces the whole application, and the list does not send its
notes.

## Pending

Decisions deferred to later blocks, and things worth knowing before them:

- **Lever**, for the companies that are there, such as Palantir; and editing the list of
  companies on the screen, which today is a file.

- **That a posting which leaves Himalayas is closed there.** On 2026-12-26 none left between two
  checks. Take those the sync closed and ask for each one at
  `https://himalayas.app/jobs/api/companies/<company>/jobs/<slug>`: 200 is open, 410 closed.
- **The marks of place have nothing to read.** `place_mark()` needs the "Headquarters:" line of We
  Work Remotely. Of the 177 postings of Himalayas open to the whole world on 2026-12-26, two said
  in their text that they only hire in the United States, so nothing was built for them. The marks
  stay for the postings already read, and in case that source comes back; **Hide “Says no”** was
  removed.
- **Leaving the default profile without a country.** The postings Himalayas listed for the country
  are over half of its open ones, so the 50% cut closes none of them, in every sync. Going from one
  country to another did close them.
- **A technology cannot be removed from a job in an adapted resume.** The stack is printed as
  the facts have it. It was left out of B38, for a block of its own.
- **Why them does not search the web.** It has only the posting and the facts. Claude has a tool
  for it, at US$0.01 a search on 2026-12-26; OpenAI and the local models would need their own.
- **No real model has written why them in Spanish.** It was tried in English.
- **No real model has revised a resume with a bullet added by hand.** It gets it as one more
  fact, and the tests use a fake model.
- **Reloading while a resume is written forgets it.** The screen offers **Adapt resume**
  again, and the API answers that one is being written. Nothing is paid twice, but the
  user has to come back later to open it. The same happens with a summary.
- **A small model reads some postings wrong.** In the last ten real ones, `qwen3.5:9b` gave
  something preferred as required in two. It can also say the same in both columns, such as a
  level of English. The screen says that it can be wrong, and the original is right below.
- **GPT-6.2 Sol has not been tried** for summaries: there was no OpenAI key.
- **On a low window the summary starts below the fold.** At 1366x768 only its first line
  shows without scrolling; at 1920x1080 it is whole.
- **The screenshots of the README are from B21**: they lack the summary, and `Investment`
  still says `By model`.
- **Pinned CI versions are bumped by hand.** Actions are pinned to commit
  SHAs (`checkout` v7.0.1, `setup-uv` v10.3.3, `setup-node` v7.2.0). Get a new tag's SHA with
  `git ls-remote --tags <repo-url> refs/tags/<tag>` and change the SHA and its
  `# vX.Y.Z` comment together. uv 0.11.13 is pinned in the Dockerfile and in
  `ci.yml`: bump both together. Node is the major version of
  `web/.node-version`, and the `web` stage of the Dockerfile repeats it. The
  runner is `ubuntu-24.04`, moved only on purpose. A `.github/dependabot.yml` for `github-actions` could automate the
  SHA bumps; not decided.
- **The required check is the job id.** Renaming the `backend` or `frontend`
  job leaves every PR waiting for a check that never reports; change the
  ruleset with it.
- **The extension reads LinkedIn as it was on 2026-12-21.** When it stops reading
  something, save the page and cut it down to a new fixture in
  `extension/tests/fixtures/`, with nothing personal in it. Only the interface in
  Spanish has been seen: for others, the words of the workplace are a guess
  (`WORKPLACES` in `read.ts`), and an unknown one is stored as null.
- **`e2e` and `extension` are not required checks yet.** `backend` and `frontend` are.
  Add them to the ruleset: until then, a PR that breaks them can be merged. The picker
  offers a job once it has run.
- **After changing the API, run `npm run gen:api` in `web/`.** It rewrites
  `openapi.json` and `schema.d.ts`; commit both. `openapi-typescript` runs
  through `npx`, with its own TypeScript 5.9: it cannot be installed next to
  TypeScript 7.
- **The API takes any two capital letters as a country.** `UK` is not one (it is
  `GB`), and on 2026-12-18 a profile with it lost 22 postings with no error. The
  editor offers only the 249 real ones, so it takes a hand-made request.
- **A new level in Get on Board** is shown to everyone, and every sync logs a
  warning. Add it to `Seniority` in `domain/entities.py`, run
  `npm run gen:api` and give it a name in `SearchFields.tsx`. No CHECK in the
  database limits the levels: a row written by hand can hold any text.
- **Reloading at "What are you looking for?" loses that step.** The resume is
  stored, so the welcome goes to it. **Add a profile** has the same fields.
- **Why a posting was left out.** The screen does not say it.
  `prefilter.reasons()` does, if it is ever needed.
- **Markdown pasted into Get on Board.** In 6 postings on 2026-12-12 the text
  has `## ` and ` - ` but no line breaks, so a whole section becomes one
  heading. It already comes like that from the source.
- **Testing the ruleset.** GitHub accepts a direct push to `main` of a commit
  that is the head of an open PR meeting every rule, and marks that PR as
  merged: that is how B2 reached `main`. To test that direct pushes are
  rejected, push a commit that no PR covers.

- **New migrations are numbered by hand.** `file_template` names revisions
  `<rev>_<slug>.py` and Alembic has no sequence token, so create each one with
  the next number: `uv run alembic revision --autogenerate --rev-id 002 -m
  "..."`. Without `--rev-id` the file gets a random hash as its name; Alembic
  still works, since it orders revisions by `down_revision`.
- **The post-write hook.** It runs `ruff check --fix` before `ruff format`,
  so it reports E501 on lines that the formatter then wraps; only what
  `ruff check .` still reports afterwards matters (long string literals,
  which have to be split by hand). In a revision created without
  `--autogenerate`, `ruff check --fix` removes the unused
  `from alembic import op` and `import sqlalchemy as sa`; add them back when
  writing the body.
- **What `alembic check` misses.** It compares server defaults only because
  `migrations/env.py` sets `compare_server_default=True`, and it never compares
  a check constraint's condition nor a partial index's `WHERE`.
  `test_migrations.py` covers those two by comparing `pg_get_constraintdef()`
  and `pg_indexes.indexdef` between the migrated database and one built with
  `create_all()`.
- **Check constraints need a name.** The naming convention in
  `models/base.py` builds `ck_<table>_<name>`, so every `CheckConstraint`
  needs `name=`.
- **A nullable JSONB column needs `JSONB(none_as_null=True)`.** Without it, a
  Python None is stored as the JSON value `null`, which `IS NULL` does not
  match, and nothing fails (seen in B11 with `validation_json`).
- **A new table that references one the tests empty.** Add it to the
  `TRUNCATE` of `tests/integration/conftest.py`: Postgres refuses to truncate
  a table that another one references unless both are listed, and every test
  that uses the `session` fixture errors.
- **Indexes with `DESC` are declared after the class**, from the mapped
  column (`SyncRunRow.started_at.desc()`): written as `text("... DESC")`, the
  naming convention silently leaves that column out of the index name.
- **Integration tests need `TEST_DATABASE_URL`.** It is in `.env.example`;
  without it in `.env`, the tests in `tests/integration` error. They drop and
  recreate that database (and `<name>_models_test`) on every test, so its name
  must end in `_test`. The sync tests use `<name>_sync_test`, migrated once per
  session and emptied with `TRUNCATE` before each test, not by rolling back a
  transaction: inside one, `now()` never moves and closing cannot be tested.
  Fixtures live in `tests/integration/conftest.py`, plain helpers (`alembic()`,
  `connect()`...) in `tests/integration/database.py`, and `FakeSource` in
  `tests/fakes.py`: with pytest 9.2 and `--import-mode=importlib`,
  `from tests.fakes import ...` works without extra configuration.
- **What a downgrade does is not tested.** The round trip to base passes even
  if a revision's downgrade forgets a `drop_column` or a data change, because
  001 drops the tables anyway; 003's downgrade was checked by hand with
  `psql`. If it gets covered, use one generic test that goes up and down one
  revision at a time and compares the schema, not a test per revision.
- **ruff formats Markdown too.** `ruff format --check .` also checks the Python
  blocks in `.md` files: an inline comment past the line length in a sketch of
  `IMPLEMENTATION.md` turns CI red.
- **`SOURCES` equals the enabled seed.** `test_migrations.py` asserts that the
  slugs in `sources_for()` are the enabled rows of `sources`, and `weworkremotely`. Enabling a
  source in a migration before its adapter exists needs that test changed.
- **Same company and title merge, even within one source.** Decided in B7:
  the posting shows the first listing whole, and every listing keeps its own
  sighting. On 2026-12-11, 26 postings had more than one sighting, all from a
  single source (15 WWR, 11 Get on Board, one of them with four listings); no
  posting was listed by both sources, so the merge across sources has no real
  case yet.
- **Decoration outside brackets.** `title()` only drops decoration inside
  brackets, so `Senior Backend Engineer - Remote` and `... (Remote)` get two
  keys: a visible duplicate, not a lost posting (strict xfail in
  `test_normalize.py`).
- **What mypy does not check.** `JobPostingRow.language` is typed
  `Language`, so mypy checks reads and attribute assignments, but not
  constructor keywords nor the dicts given to `insert(...).values()`, which is
  what the upserts in `repositories/postings.py` use. There, only the CHECK
  constraint stops a value other than `'es'` or `'en'`.
- **Resume language for a posting without one.** `detect()` returns None
  when no stopword list reaches 5% of the words (1 of 1153 postings on
  2026-12-11, in German). The prefilter drops it when the profile sets
  `languages`; its resume is in the language of the facts (B17). Portuguese
  still comes out `'es'`: it shares `de`, `que` and `para`.
- **Unknown Get on Board locations.** On 2026-12-11 two postings named ids
  the adapter's tables lack: the region `europe` and the country
  `south_africa`. They pass the region rule with eligibility None, and every
  sync logs a warning for each. Adding them is one entry each in
  `_REGION_IDS` (`europe`) and `_COUNTRY_CODES` (`ZA`), with a test.
- **What the prefilter does not filter.** There is no "remote only" filter for
  whoever lives in the country of a hybrid posting, and no filter by city.
- **A renamed posting starts over.** When a source renames a posting,
  the old posting is closed as an orphan and the new one starts as `new`. B9
  decided not to carry the status over: a dismissed posting that comes back
  costs a click, and carrying it over would hide an opening that really
  changed. B20 decided the same for an application: it stays on the old
  posting, with the title and the description the user applied to. The new one
  shows as `new`, so the user could apply twice. By 2026-12-18 it had happened
  twice, both in one sync (two postings of WiTi), to none with an application.
  `SyncSummary.orphans_closed` counts how often it happens.
- **What the match does not see.** Only technologies that are in
  `tech_vocabulary.toml` or in the user's stacks, and not which ones are required.
  On 2026-12-19, 921 of 1193 open postings had one, with a median of 40%. A word
  taken for a technology by mistake goes in its `not_in`, with one line.
- **After an update, Chrome may show the old screen.** The API serves `index.html`
  with no `Cache-Control`, so the browser may keep it for a while without asking;
  Ctrl+Shift+R brings the new one. Seen on 2026-12-21. `Cache-Control: no-cache` on
  that file alone would fix it: the names of the others change with each build.
- **The match is not in the list.** To work it out for all the open postings takes
  over a second, on each load. It would have to be stored, and change with the facts.
- **The `office:` variant stays** while Postings does not draw its forms on paper: it
  is what tells its fields from those of the welcome and the resume.
- **Postings is made for 1280 px and up.** Its three columns do not stack on a
  narrower window (decided in B24: mobile does not matter).
- **The largest model of each provider is written by hand** (`LARGEST` in
  `adapters/llm/prices.py`). When a larger one comes out, `Investment` keeps
  recommending the old one until it is changed.
- **`Investment` says to change `LLM_MODEL` to upgrade**, also when `LLM_MODEL_RESUME` is
  the line that counts.
- **Ollama on Linux has not been tried**, and neither has any local model but
  `qwen3.5:9b`.
- **An application is ignored only if the user says so.** Nothing marks it as
  `ghosted` after some time, so `Waiting` grows with the ones nobody updates. B33
  will mark many at once, always by hand.
- **Applications draws every sheet, with no pages.** With 500 made-up ones it opened
  in 0.64 s on 2026-12-22, and scrolling 334 took 24 ms a frame. Pages are for when
  it is felt.
- **Months outside Chrome.** `<input type="month">` has a picker only in
  Chromium. Firefox and Safari show a text box, which asks for `2023-07`; it has
  not been tried there.
- **What the marks of an import do not see.** Contact details, places and dates
  (decided in B16: the user reads them), a bullet under the wrong job, something
  left out, and, in what was typed, an exaggeration without a number, a
  technology or a name ("helped" turned into "led").
- **Reloading during the review loses the draft**, and the call that wrote it is
  paid. The page asks before leaving. Keeping it would mean storing a draft;
  decided against in B16.
- **Dates away from their job.** A PDF can give its text in another order: one
  printed by Chrome with the dates floated to the right gives them all first.
  The model put the four of the test back in their place; nothing checks it.
- **A degree that was dropped.** No graduation date means still studying, and
  the resume prints "In progress" (or "En curso"), next to whatever the degree
  says. Whoever dropped out has no right option but to leave it out.
- **The first real call to OpenAI** will tell whether its adapter works:
  the request, the strict schema and the shape of the answer come from its
  SDK's types, not from a real response. Its prices come from `genai-prices`;
  only `gpt-4o` was checked to have one.
- **Adapted resumes are 2 pages too** for the author's facts: nothing was left
  out for length on 2026-12-16. Shorten it in the prompt only if it matters.
  B18 dropped `too_long`, which would have warned on every resume; B19 shows
  the number of pages instead.
- **Fallbacks are tested with made-up responses.** `usage.iterations` is read
  as the documentation describes it; no real call has fallen back yet.
- **The base resume has no version.** `base.pdf` stores no row, so an
  application sent with it records no resume, the same as one where the user
  did not say which. Storing it needs the whole facts as an `AdaptedResume`.
- **psycopg on the Windows host.** psycopg does not notice a refused connection
  and waits for the full `connect_timeout` (3 s) per address. `localhost`
  resolves to `::1` first, where compose publishes nothing, so every
  connection to `localhost` took 3 s, successful ones included (B4 measured
  70 s for the integration tests, 10 s with `127.0.0.1`). `.env.example` uses
  `127.0.0.1`; an older `.env` that says `localhost` should be updated. In the
  Linux container it fails immediately. Root cause not verified.
- **No LICENSE.** Without one, nobody may reuse the code. `html2text` is
  GPL-3.0-or-later; MIT, Apache-2.0 and GPL-3.0 are all GPL-3.0-compatible.
- **Numbers of several words.** `numbers_in()` multiplies ("veinte mil", "two
  hundred thousand") but does not add: "dos mil quinientos" is 2000 and 500, so
  a resume that says 2,500 gets a false alarm. Writing it in digits avoids it.
- **What the validator does not read.** Only numbers, named technologies and
  levels: "Collaborated on" rewritten as "Led" passes, and so does an invented
  concept ("microservices"). A technology missing from `tech_vocabulary.toml`
  is not checked, and a name missing from it (an alias) is a false alarm; add
  either with one line and `docker compose up -d --build`. Reports already
  stored do not change.
- **Resumes from before B18 have no report** (`validation: null`): the
  screen says "Not checked". Regenerating checks it, and so does saving an
  edit.
- **Editing a resume loses what the model wrote.** An edit is saved in the
  same version (B19), so the model's text is gone once it is saved, and the
  comparison with the version before shows only the edited text. Keeping it
  would need a column or a version per edit; not decided.
- **A note revises the latest version, not the one on screen.** On the screen
  of an older version, a note revises the newest one in that language; the
  hint under the box says so. `POST /api/jobs/{id}/resume` takes no version
  id.
- **The note is not stored.** A version written from a note records neither
  the note nor that there was one.
- **Add puts back the facts' text, in the facts' language.** In a resume in
  another language that bullet has to be translated by hand.
- **Terms copied from the posting.** An idea to catch inventions the
  vocabulary lacks: flag the words of the resume that the posting has and the
  facts do not. Tried on 2026-12-16 on one real resume: counting any
  capitalized word gave only false alarms (sentence starts, translated words),
  and counting only words shaped like names (`GraphQL`, `AWS`) would miss
  Kubernetes or Terraform. Not built.
