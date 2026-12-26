# Job Radar verification map

The maintained source for verifying what a user of Job Radar can do. Read this index before
driving the app, then use the file of the feature as the recipe.

## Baseline preconditions

- `verify.mjs up` ended with `Ready:`. `verify.mjs` is short for
  `node .claude/skills/verify-jobradar/scripts/verify.mjs`, from the root of the repo.
- Each journey starts by emptying the database and filling it with:
  - 20 new postings, from `Example 0` (the newest, id 1) to `Example 19`, all listed by We
    Work Remotely.
  - The resume of `Ada Example`: jobs at Acme and Globex, no projects.
  - Two profiles: `All postings` (id 1, the default) and `Ten words` (id 2).
  - No adapted resumes, no applications, and sources that were never checked.
- Never drive an instance that `up` did not start, and never port 8000.

## Driving conventions

- One journey per feature, in `journeys/<feature>.spec.mts`. It covers the sub-features that
  its file marks with **driven**; the others have to be added before claiming them.
- Prefer roles and accessible names to CSS and position.
- The name of a region tells apart what repeats: `Save` is in `Application`, in the resume and
  in the search profile.
- Wait for what changes, never for a fixed time.

## Proof and skip reporting

- Report the sub-features by their id, with the folder of the evidence.
- A change is proved with a second view: `proof.stored`, a reload, or `verify.mjs sql`.
- Report what was not reached, and why. Do not report it as verified through another path.

## Feature entry contract

Each file starts with an H1 and one paragraph, and has exactly these H2, in order:
`Sub-features`, `How to get to it (user POV)`, `Driving it with verify.mjs` and `Gotchas`.
Name only what a user does, the handles, the state it needs and what proves it.

## Features

- [Triage postings](./triage-postings.md): open, dismiss, restore and filter.
- [Summarize a posting](./summarize-posting.md): have a model read it, and its cost.
- [Adapt a resume](./adapt-resume.md): write it, check it, edit it, download it, and its cost.
- [Edit an adapted resume](./edit-adapted.md): the order of its jobs, what is left out, and new bullets.
- [Why them](./why-them.md): the answer for the form, written with the resume or on its own, and copied.
- [Track an application](./track-application.md): apply, follow its status, delete it.
- [Check the sources](./check-sources.md): fetch new postings.
- [The first resume](./first-resume.md): the welcome, its six steps and the first search.
- [Edit the resume](./edit-resume.md): its parts, their order, and the PDF of all of it.
- [Search profiles](./search-profiles.md): make, change and delete them, and the marks of place.

## Left out on purpose

- **The Chrome extension** (`extension/`) and **Sent from LinkedIn**: it sends only to port
  8000, so it cannot be driven against these instances. Its tests are in `extension/src/`.
