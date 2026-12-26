---
name: verify-jobradar
description: Drive the real Job Radar (web UI, API and Postgres, with a fake model and made-up postings) in a throwaway copy, and keep proof of what it did. Use after changing src/, web/, migrations/ or the Dockerfile and before saying that it works, to reproduce a bug on the screen, or to take screenshots of a feature.
---

# Verify Job Radar

Job Radar is a web app for one person: a React screen on a FastAPI API and Postgres. This
skill runs a copy of it built from the code on disk, uses it in a real Chromium as a person
would, and keeps what was seen and what was stored.

The copy is the repo's own testbed (`testbed/compose.yml`) with another name and port. The
API, the screen, the database and the PDFs are the real ones. Only the model and the job
sources are fakes.

**Never drive port 8000.** That is the user's own Job Radar, with their resume and their
applications, and it is often running. Port 8100 is the testbed of `e2e/` and `perf/`. The
script refuses both.

Everything goes through one script. Run it from the root of the repo; it needs Docker and
Node 24:

```bash
node .claude/skills/verify-jobradar/scripts/verify.mjs <command> [--port 8200]
```

| Command | What it does |
|---|---|
| `up` | Builds this checkout, starts it with an empty database, migrates and seeds it |
| `doctor` | Says whether the instance is worth driving. Changes nothing |
| `drive <journey> [...]` | Runs `doctor`, then the journeys, and keeps the evidence |
| `sql "<query>"` | Reads the database. Writing is refused |
| `logs` | The log of the API |
| `down` | Removes the containers, the network and the image. The evidence stays |

## Launch

```bash
node .claude/skills/verify-jobradar/scripts/verify.mjs up
```

It is ready when it prints `Ready: http://127.0.0.1:8200`, after all the checks of `doctor`.
Some 15 seconds with Docker's cache, a few minutes the first time. It also installs
Playwright in `e2e/` if it is missing.

**Run `up` again after every change to the code.** The image holds a copy of it, and nothing
reloads. `doctor` and `drive` refuse an instance older than the code.

Two instances can run at once: give each its own `--port`, and pass it to every command.
Two checkouts need two ports. Journeys on the same instance cannot run at once, because each
one empties the database first; to go faster, split them between two instances.

## Doctor

```bash
node .claude/skills/verify-jobradar/scripts/verify.mjs doctor
```

Run it first whenever something looks off. It checks that the containers are healthy, that
the port is theirs, that the API answers, that the model is the fake one, and that the image
was built from the code as it is now, uncommitted changes included. Each line that fails says
what to do. There is no login to check.

## Drive

1. Read [features/README.md](features/README.md) and the file of the feature you changed.
2. Run its journey: `verify.mjs drive adapt-resume`. Several names run one after another.
3. If the journey does not go through what you changed, it proves nothing about it. Add a
   step to it, or write another in `journeys/`.

A journey is a Playwright test that uses `harness.mts`:

```ts
import { expect, posting, test } from '../harness.mts'

test('scratch-dismiss', async ({ page, proof }) => {
  await page.goto('/')
  await posting(page, 0).click()
  await page.getByRole('button', { name: 'Dismiss' }).click()
  await expect(posting(page, 0)).toBeHidden()
  await proof.screen('dismissed')
  const job = await proof.stored('dismissed', '/api/jobs/1')
  expect(job.status).toBe('dismissed')
})
```

- `posting(page, n)` is the link of `Example n` in the list; its id in the API is `n + 1`.
  `openTab(page, 'Seen')` goes to a list and waits for it.
- Every test starts from the same seed: 20 new postings and the resume of Ada Example.
- `hiresIn(n, 'worldwide' or ['US'], text)` prepares what the source of a posting says of
  places. It writes in the database, because nothing on the screen can: only for setting the
  scene, never for what is being proved.
- Name `journeys/scratch-<something>.spec.mts` what is only for this change: git ignores it.
- Find things by role and name, as the app has no test ids to drive it with. To look for
  them, open `http://127.0.0.1:8200` in a browser, or read any `.aria.yaml` of the evidence.

The tests of `e2e/` are another thing: they run in CI, are few on purpose, and keep nothing
when they pass. Do not move journeys there.

## Evidence

`drive` prints the folder: `.claude/skills/verify-jobradar/evidence/<date>_<port>_<journey>/`.
Git ignores it. Inside:

- A folder per journey, numbered in order: `.png` and `.aria.yaml` of each screen, `.json` of
  what the API had stored, and files such as the PDF.
- `traces/`: every click, request and console line. Open one with
  `cd e2e && npx playwright show-trace <path to trace.zip>`.
- `run.json`: the commit, whether there were uncommitted changes, and whether it passed.
- `results.json` and `api.log`.

What counts as proof:

- **The user's path.** Click what they click. The API is for preparing what is not being
  proved, and for reading what was stored; never for doing the action itself.
- **The action and its result**, not only the last screen.
- **What was stored, as well as what is seen.** The list marks a posting before the API
  answers, so a screen alone does not prove that it was saved. Read it with `proof.stored`,
  or reload.
- **Look at the pictures** before saying that it looks right. A journey that passes does not
  see a broken layout.
- **Say what the fakes leave out.** The model returns the facts as they are plus "It ran on
  Kubernetes.", and the only source lists three postings of `Synced Example`. So this never
  proves a prompt, a provider (Anthropic, OpenAI, Ollama), importing a resume with a model, or
  reading Get on Board and We Work Remotely. For those, run their tests in
  `tests/unit/adapters/`, and tell the user what is left to try for real, because it may cost
  money.

If a journey fails, do not weaken it to make it pass: either the app is broken, or it changed
and the feature file has to say so.

## Cleanup

```bash
node .claude/skills/verify-jobradar/scripts/verify.mjs down
```

Once per port, also after a run that failed. It removes only the Compose project
`jobradar-verify-<port>` that this checkout started. Never stop containers by hand: the
user's own (`jobradar-api-1`, `jobradar-db-1`) look alike.

The evidence stays. A journey takes some 10 MB, nearly all in `traces/`, and nothing deletes
old ones.
