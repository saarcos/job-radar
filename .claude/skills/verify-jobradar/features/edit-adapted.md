# Edit an adapted resume

A user changes by hand what the model chose: the order of the jobs and projects, which ones
are printed, and bullets of their own. No model is paid for.

## Sub-features

- `edit-order` (**driven**): the arrows of a job change its place, on the screen and in the PDF.
- `edit-restore` (**driven**): a project that the model left out is put in with Add.
- `edit-bullet` (**driven**): a new bullet is printed, and is not in the user's own facts.
- `edit-leave-out` (**driven**): a job left out goes from the PDF, with what was found in it.
- `edit-note` (**driven**): Regenerate with a note keeps the jobs and the added bullets.
- `edit-sent` (**driven**): one that was sent has no buttons, and the API refuses to change it.
- `edit-undo`: before saving, what is left out and put back says what it said.

## How to get to it (user POV)

- Open a posting, then **Adapt resume** or **Open resume**.
- The arrows and **Leave out** are next to the title of each job and project. **Left out**, at
  the end of Experience and of Projects, has the others.
- **Add a bullet**, under the bullets of each one.

## Driving it with verify.mjs

Preconditions: the baseline, and a project added with `POST /api/projects`.

Run it whole with `verify.mjs drive edit-adapted`. Its steps:

- **Order.** `getByRole('button', { name: 'Move Globex, QA Analyst up' }).click()`. The titles
  of the region `Experience` are Globex and Acme.
- **Add.** In the region `Globex QA Analyst`, `Add a bullet` puts the focus in a new box. Then
  the button `Add: Price Tracker`. After `Save` and a reload everything is there, and
  `/api/facts` does not have the new bullet.
- **Leave out.** `Leave out Acme, Backend Developer`: the list `Jobs left out` has it, and the
  warning about Kubernetes, which was in Acme, goes.
- **Regenerate** with a note: version 2 has only Globex, with the added bullet.
- **Sent.** With an application for version 2, the buttons are gone, and a PUT answers 409.
- **Proof.** `jobs`, `projects`, `left-out`, `regenerated`, `sent`, and a PDF after each
  change: read their text, the order of the jobs is in it.

## Gotchas

- The fake model never chooses a project, so version 2 has none: that is the fake.
- The screen does not show what is printed: the PDFs do.
- The names of the buttons of a job have its role, as two jobs may be in the same company.
