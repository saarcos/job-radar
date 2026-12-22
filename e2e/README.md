# End-to-end tests

[Playwright](https://playwright.dev/) opens a real Chromium and uses Job Radar as a
person would, against the [testbed](../testbed/compose.yml): the real API and Postgres,
with a fake model and made-up data. They cost nothing and never touch your own Job Radar.

They are few on purpose. Each one takes seconds and goes through the screen, the API and
the database at once, so they cover only what breaks between those: the rest is in the
tests of each part, which are faster and say better what is wrong.

## Run them

They need Node 24 and Docker. From the root of the repo:

```bash
docker compose -f testbed/compose.yml up -d --build --wait
cd e2e
npm ci
npx playwright install chromium    # only the first time
npm test
```

After changing the app, run the first command again: the testbed is built from it. To
stop it, `docker compose -f testbed/compose.yml down`.

- `npm run ui` opens a window to run them one by one and see each step.
- `npm run report` opens the results of the last run. A test that failed has its trace:
  the screen, the requests and the console at every step.
- `npx playwright test --repeat-each=20` tells whether a new test is reliable.

On GitHub they run on every pull request, in the job **e2e**. If it fails, the report is
at the bottom of the page of that run.

## What there is

- `tests/postings.spec.ts`: a posting that is opened goes to Seen, and one that is
  dismissed can be brought back.
- `tests/resume.spec.ts`: an adapted resume says what the model made up, and reloading
  while it is written does not pay for another.
- `tests/application.spec.ts`: applying takes the posting to Applications, and closes the
  resume that was sent.
- `tests/sync.spec.ts`: a second tab cannot check the sources while the first one does.

`fixtures.ts` empties the testbed and fills it again before each test, so none depends on
another. They run one at a time, as they share that database.
