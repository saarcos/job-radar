# The first resume

Whoever opens Job Radar with no resume starts at the welcome: they import it, tell it in their
own words or fill it in by hand, review it in six steps, and say what they are looking for.

## Sub-features

- `first-entrance` (**driven**): with no resume, any address leads to the welcome.
- `first-by-hand` (**driven**): the six steps store the whole resume at the end.
- `first-search` (**driven**): the first search is saved, and Job Radar opens with it.
- `first-skip`: Skip for now goes to the postings, and stores nothing.
- `first-leave`: leaving with something written asks first.
- `first-import`: Import a PDF and Tell it in your own words, reviewed in the same six steps.
- `first-no-key`: with no key for the model, those two are switched off.

## How to get to it (user POV)

- Open Job Radar with no resume, at any address.
- **Create your resume**, on a posting, after skipping it.
- **Start with your resume**, in Resume, while it is empty.

## Driving it with verify.mjs

Preconditions: the baseline, then with no resume (`POST /testbed/reset?postings=20&facts=false`)
and with no profile that filters (`DELETE /api/search-profiles/2`). The journey does both.

Run it whole with `verify.mjs drive first-resume`. Its steps:

- **Entrance.** Open `/`. The address becomes `/welcome`, with the heading `Start with your
  resume`.
- **By hand.** `getByRole('button', { name: 'Fill it in by hand' }).click()`. The headings are
  `Profile`, `Experience`, `Projects`, `Education`, `Skills` and `Certifications`, with `Next`
  between them. Only the profile and one job are filled in, with `Add a job` and `Add a bullet`.
- **Stored.** `getByRole('button', { name: 'Save my resume' }).click()`. The heading is `What
  are you looking for?`, and `/api/facts` has the profile and the job.
- **Search.** `getByRole('button', { name: 'Save', exact: true }).click()`, and then the link
  `Open it now`. The combobox `Profile` says `My search`, the default one in
  `/api/search-profiles`.
- **Proof.** `welcome`, `job`, `search` and `postings`, with the facts and profiles stored.

## Gotchas

- `first-import` cannot be proved here: the fake model answers `The model of the testbed only
  adapts resumes`. Trying it for real asks a model, which may cost money: ask the user.
- Without deleting `Ten words`, the search is skipped and it goes straight to the postings. It
  is what the app does for whoever already has a profile that filters.
- `first-no-key` needs an instance with no key, and the testbed always has a made-up one. It is
  in `web/src/pages/Welcome.test.tsx`.
- Starting a resume checks the sources, so there are 23 postings and not 20.
- Nothing is stored until the last step. Reloading before it loses everything.
- Each step is stamped before the next one appears: wait for its heading.
- The dates of a job are month boxes with no role: `getByLabel('Start').fill('2022-05')`.
