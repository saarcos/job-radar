# Use Job Radar

How to run it, use it and call its API. To work on the code, see
[development.md](development.md).

## Run it

You need Docker with Compose v2: Docker Desktop on Windows and macOS. From the root of
the repo:

```bash
cp .env.example .env
docker compose up -d
```

Open http://localhost:8000.

`docker compose up -d` returns as soon as the containers start. The API needs a
couple of seconds more, because migrations run first: if the page does not load,
try again. Interactive API docs: http://localhost:8000/docs.

If something fails, the reason is in the API's log: `docker compose logs api`.

On every start the `api` container runs `alembic upgrade head` and only then
starts uvicorn. Postgres data lives in the named volume `jobradar_pgdata`:
`docker compose down` keeps it, `docker compose down -v` deletes it.

Both services listen on localhost only: the API on port 8000, Postgres on port 5433.

## Your first resume

While you have no resume, Job Radar starts by asking for one, in any of three
ways. The first two need [the key of a model](#the-key-of-a-model):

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

## The postings

With your resume saved, it asks what you are looking for: words, levels, your
country and regions, and languages. That is a search profile, the filter of the
list. Next to its name, **Edit** changes all it filters by, and **+ Add a profile**, the
last option of that list, makes another one. Mark every region you belong to: they are
not deduced from your country.

Press **Check sources** to fetch the postings of Get on Board, Himalayas and the job pages
of some 130 companies. Himalayas has
over 100,000, so it is asked only for those of software that take the country of your
**default** profile, or the whole world if it has none. It keeps its answers for some four
hours: checking again before that brings nothing new from it. Your resume is under **Resume**,
where you can change it whenever you want. **Download PDF** there gives it to you
on A4, with all of it, in the language you wrote it in.

One source can bring far more postings than the rest. The second list, next to the profile,
leaves only those of the source you choose, and says how many each one has in the tab you are
in. It stays when you change the tab or the profile, and when you dismiss a posting. To leave a
source out for good, use **Sources** under **Edit**.

**Open in Himalayas** takes you to the posting there, and from it to the company, often on
its own site. Anyone with a company can post, so look at the address before you give your
data, and leave if it asks for money or to install something.

The companies, such as Anthropic, OpenAI, SpaceX, Stripe or GitLab, are in
[`companies.toml`](../src/jobradar/adapters/sources/companies.toml): add or remove one there,
and build the app again. Only their software jobs are kept.

**Weak** has what you would only start in, so that you can see what was set aside. It is
empty until you fill in either of these, in the welcome or under **Edit**. Each profile has its
own:

- **Titles in fields where you would start from zero**, such as `devops`: a posting whose
  title mentions one goes to Weak, whatever technologies it names.
- **Technologies in your resume, at least (%)**: out of those a posting names, as in
  **Match**. With 40, one that names five needs two of yours. One that names none stays in the
  list, and so does everything if your resume names none.

A posting that takes beginners stays in the list all the same: it asks for two years or fewer
or, if it gives no years, its title or its source calls it junior, an internship or similar.
That is only for a profile that looks for such jobs: one with levels marked, and neither
**No experience** nor **Junior** among them, sends those to Weak too. A posting that does not
say its level counts as one that does not take beginners.

The percentage counts Git as much as the main language of the job, so some end up on the
wrong side. Start low, look at Weak from time to time, and change it.

**Abroad**, the last tab of the list, has what hires only where you are not and may take you
all the same: its text says that they sponsor visas or help with the move, it does not ask
for a citizenship or a permit you would need to have already, and neither its title nor the
years it asks for are above the levels of your profile. One that says nothing of it is left
out, even if the company does help. The tab is there only if the profile says where you are. What you dismiss goes to **Dismissed**, as from
any other tab. The place is read from the name of an office or a city, and can be wrong.

These companies leave some postings open for months or years, and a profile hides those older
than its days. To see them, raise the days under **Edit**.

With a country in the profile, the list also says what a posting that is open to the
whole world tells of it in its text. Only those of We Work Remotely say it in a way that it
can read, and that source is turned off, so new postings have no mark:

- **Open to you**: it names your country or one of your regions.
- **Maybe only**: it names other places, but may hire outside them: "United States | Remote", or
  a text that says that other locations will be considered. Read it before you discard it.
- **Says no**: its location is somewhere else, such as "Remote - USA", or a sentence limits it to
  another place. The company could still make an exception.

The list starts with the **Open to you**, then come those with no mark, the
**Maybe only** and last the **Says no**; in each group, the most recent first.

Next to it are the years of experience it asks for, the most if it names several. Open
the posting to find the sentences they come from highlighted in its text. There is no model in it, only rules,
and they can be wrong.

**Match** compares the technologies that the posting names with those in your
resume, with no model. It does not count years nor spoken languages, and does not
tell what is required from what is a plus.

## Summarize a posting

Open a posting and press **Summarize**, over the original text. A language model reads it
and says, in English, what the work is, up to five things it asks for, and the terms that
could make you turn it down: contract, hours, on-call duty, travel, clearance and languages.
Nothing is read until you press it.

The summary stays with the posting, and seeing it again costs nothing. If a source changes
the text, the summary is gone and the button is back.

**It can be wrong**, and nothing checks it: a small model at times takes something preferred
for something required. Use it to discard a posting, and read the original before you apply.
It does not say whether they hire in your country: [the marks of the list](#the-postings) do.

## Adapt your resume

Open a posting and press **Adapt resume** to have that resume adapted to it: a
language model chooses, reorders, rewrites and translates your facts, in the
language you pick. It takes some 20 seconds, and on 2026-12-16 it cost about
US$0.07 with Claude Opus 5.5. Asking again for the same posting and language
returns the same resume at no cost: the posting then offers **Open resume**.
Every call is recorded with its estimated cost, and **Investment** shows what
they add up to, by task and model, next to how your applications are going. The average it
gives is that of a resume, so cheap summaries do not lower it.

The resume opens on a screen of its own, next to the posting. Each text is shown
over your original, with the bullets that were left out below, and what changed
since the version before in the same language is marked. You can edit every
text, move or remove bullets and put back one that was left out with **Add**.
**Save** keeps it in the same version, with no model.

The arrows next to a job or a project change their order: put your QA job first for a
QA posting. **Leave out** takes one off the resume, and **Add**, under **Left out**, puts
it back at the end; the projects that the model did not choose are there too. A job that
is left out may show as a gap between dates. **Add a bullet** writes one of your own. It is
only in this version: to have it in every resume, add it in **Resume**.

**Regenerate** asks the model again. With **What to change** filled in, it revises the
latest version and changes only that (about US$0.065 on 2026-12-17): your jobs stay as you
left them, and it gets the bullets you added, which it may reword or leave out as any
other. Empty, it writes the resume again from your facts, without any of that. Either way the version before stays.

**Why them**, below the resume, answers the form that asks why you are interested in the
company. It is written with the resume, from your facts and the posting, and it is not in the
PDF. Edit it, **Save** and **Copy** it, there or with **Copy why them** on the posting. **Write
only this again** has the model write another one and leaves the resume as it is (about US$0.04
on 2026-12-26). Give it your real reason if you have one: it is the only part that the model
cannot know. A resume from before this has it empty, and **Write it** fills it in.

Each adapted resume is checked against your facts, with no model, when it is
written and every time you save it: a number or a named technology your facts
lack is shown next to the text it is in, and so is what is worth a look, such as a number of
**Why them** that is only in the posting. Nothing
else is checked, so **read each resume before sending it**. If a technology you
did use is flagged because you wrote it under another name, add that name to
`src/jobradar/domain/tech_vocabulary.toml` and run `docker compose up -d --build`.

## The key of a model

Adapting a resume, summarizing a posting and the two ways of writing the first resume with a
model need the key of one provider in `.env`, `ANTHROPIC_API_KEY` or `OPENAI_API_KEY`, and the
model in `LLM_MODEL` as `provider:model`; the default is
`anthropic:claude-opus-5-5`. After setting the key, run `docker compose up -d`
again. Both providers bill for what you use. Everything else works without a key, and
so does [a model on your own computer](#a-model-on-your-own-computer).

Each task can have a model of its own, in the same form. Left empty, it asks the one in
`LLM_MODEL`:

| Line of `.env` | What it does |
|---|---|
| `LLM_MODEL_RESUME` | Adapts your resume to a posting |
| `LLM_MODEL_IMPORT` | Reads your PDF, or what you type, to write the first one |
| `LLM_MODEL_SUMMARY` | Summarizes a posting when you ask for it |

A summary does not need the largest model. Any of these is enough:

| `LLM_MODEL_SUMMARY` | Cost of a summary | Tried |
|---|---|---|
| `ollama:qwen3.5:9b` | Free, [on your own computer](#a-model-on-your-own-computer) | With 40 real postings. In the last ten, two took something preferred for something required |
| `anthropic:claude-sonnet-5-6` | About US$0.01 | With five made-up postings, and no mistakes in what they ask for nor in their terms |
| `openai:gpt-6.2-sol` | About US$0.01 | **Not tried** |

The last two cost US$2 per million tokens read and US$10 per million written, on
2026-12-26. With the line empty and `LLM_MODEL` as it comes, Claude Opus 5.5 writes the
summaries, at twice that cost.

What is sent to the model:

- To adapt a resume: the posting and your facts, without your name or contact
  details.
- To summarize a posting: its title, its company and its text. Nothing about you.
- To import a PDF: **all its text, with your name, email and phone**. The screen
  says so before you send it.
- To write it from your own words: what you type there, as you type it.

## A model on your own computer

Any of those tasks can ask a model that runs on your computer, through
[Ollama](https://ollama.com). It is free, needs no key, and what it reads does not leave
your computer. In exchange, it writes worse than a large one and is slower.

1. Install Ollama and leave it open. It runs outside Docker.
2. Download a model that fits in your graphics card: `ollama pull qwen3.5:9b` takes
   6.6 GB.
3. In `.env`, write `ollama:` and its name where you want it. To read your PDF with it and
   keep adapting with another one: `LLM_MODEL_IMPORT=ollama:qwen3.5:9b`.
4. Run `docker compose up -d` again.

What to expect, tried from 2026-12-24 to 2026-12-26 with `qwen3.5:9b`, a Radeon RX 6700 XT
of 12 GB and a made-up resume:

- **Time**: 37 seconds to adapt a resume and 5 to 8 to summarize a posting, and some 15
  more to load the model on the first call. A minute after the last call, the graphics
  card is free again.
- **Memory**: 6.6 GB of the graphics card. Job Radar asks for a context of 32,768 tokens,
  whatever Ollama is set to. A model that does not fit whole is much slower.
- **Quality**: it copied a resume well but for the dates, which it left empty. Read what
  it writes with more care than with a large model.

Models that Ollama runs on its own servers, whose names end in `cloud`, are refused: they
are not on your computer.

If Job Radar says that it could not reach Ollama, check that it is open. If it listens
somewhere else, set `OLLAMA_URL` in `.env`. **On Linux this has not been tried**: Ollama
listens only to its own machine, and Docker comes from another address, so it may need
`OLLAMA_HOST` set to an address that Docker can reach. Do not open it to your whole
network: it asks nobody for a password.

## Your applications

When you apply to a posting, press **Mark as applied** in it, with the version of
the resume you sent. The posting leaves the list and shows under
**Applications**, even after it closes. Its status, your notes and the date of
each change are in the posting. The resume you sent can no longer be edited, so
that you know what they read; **Regenerate** writes another version.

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

Everything on the screen works from `curl` too, or from the interactive docs, at
http://localhost:8000/docs.

The commands are for bash: on Windows, run them in Git Bash, not in PowerShell. They go
in order, with the ids of a new Job Radar: if yours answers with others, use those.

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
# has the id of the version; here, 1. Calls the model only if there is none yet.
curl -X POST localhost:8000/api/jobs/1/resume \
  -H "Content-Type: application/json" -d '{"language": "en"}'
curl -o cv-en.pdf localhost:8000/api/resume-versions/1.pdf

# The versions of posting 1, the newest first, and one of them whole: its facts,
# what it prints, what the validator found and its pages.
curl "localhost:8000/api/resume-versions?job_posting_id=1"
curl localhost:8000/api/resume-versions/1

# Ask the model to change only that in the latest English version of posting 1.
curl -X POST localhost:8000/api/jobs/1/resume \
  -H "Content-Type: application/json" \
  -d '{"language": "en", "regenerate": true, "note": "Make the headline shorter."}'

# Ask the model to write again only why you want the job, from your own reason, or
# from null. The rest of version 1 stays as it is.
curl -X POST localhost:8000/api/resume-versions/1/interest \
  -H "Content-Type: application/json" -d '{"reason": "I have bought from them for years."}'

# Record that you applied to posting 1 with version 1 of its resume; null if you
# did not record which. The answer has the id of the application; here, 1.
curl -X POST localhost:8000/api/jobs/1/application \
  -H "Content-Type: application/json" \
  -d '{"status": "applied", "resume_version_id": 1, "notes": null}'

# How it is going. It is stored whole: send the three fields.
curl -X PUT localhost:8000/api/applications/1 \
  -H "Content-Type: application/json" \
  -d '{"status": "interview", "resume_version_id": 1, "notes": "Call on Monday"}'
curl localhost:8000/api/applications

# What the model has cost so far, in all and by model. An estimate, in US$.
curl localhost:8000/api/spend

# Hide a posting, and list the hidden ones. Posting 1 would not be there: you applied
# to it.
curl -X PATCH localhost:8000/api/jobs/2 \
  -H "Content-Type: application/json" -d '{"status": "dismissed"}'
curl "localhost:8000/api/jobs?status=dismissed"
```

A search profile does not deduce your regions from your country: list them all.
