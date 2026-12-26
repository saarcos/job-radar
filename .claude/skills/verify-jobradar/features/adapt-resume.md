# Adapt a resume

A user has their resume rewritten for a posting, sees what the model made up, corrects it by
hand, downloads the PDF, and can have it written again. What each call cost is in Investment.

## Sub-features

- `adapt-write` (**driven**): Adapt resume writes it and opens it.
- `adapt-check` (**driven**): what the facts do not back is listed, and stops nothing.
- `adapt-edit` (**driven**): what is edited and saved is there after a reload.
- `adapt-pdf` (**driven**): Download PDF gives the version as it was saved.
- `adapt-regenerate` (**driven**): Regenerate writes another version, and keeps the first.
- `adapt-reopen` (**driven**): the posting then offers Open resume, at no cost.
- `adapt-cost` (**driven**): Investment adds up every call.
- `adapt-language`: Resume language, on the posting, writes one per language.
- `adapt-bullets`: bullets are moved, removed and put back with Add. Jobs, projects and new
  bullets are in [Edit an adapted resume](./edit-adapted.md).

## How to get to it (user POV)

- Open a posting and press **Adapt resume**, under **No draft**.
- With one written, **Open resume** or **Download PDF** there, under **Draft**.
- **Version n**, on a sheet of Applications. That one was sent, so it cannot be edited.
- **Investment**, in the main navigation, for the cost.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive adapt-resume`. Its steps:

- **Write.** On a posting, `getByRole('button', { name: 'Adapt resume' }).click()`. It says
  `Writing` for some 3 seconds, and the address becomes `/resume-versions/1`.
- **Check.** `getByRole('list', { name: 'It says what your facts do not' })` has one item,
  with `Kubernetes`.
- **Edit.** Fill the textbox `Headline`. The link `Download PDF` is disabled until
  `getByRole('button', { name: 'Save' }).click()` and the status `Saved`. After a reload, and
  in `/api/resume-versions/1`, the headline is the new one.
- **Download.** `getByRole('link', { name: 'Download PDF' }).click()`. The file starts with
  `%PDF-` and is kept as `resume.pdf`.
- **Regenerate.** Fill the textbox `What to change` and
  `getByRole('button', { name: 'Regenerate' }).click()`. The address becomes
  `/resume-versions/2`, and the posting has two versions.
- **Reopen.** `Back to the posting`, then `Open resume`: version 2, with nothing written.
- **Cost.** In Investment, the row `Adapted resumes` says `$0.14`, and `/api/spend`
  two calls.
- **Proof.** `writing`, `marked`, `edited`, `regenerated`, `investment` and `resume.pdf`.
  Open the PDF: the headline is the edited one.

## Gotchas

- The fake model ignores `What to change`, and Regenerate goes back to the text of the facts.
  That is the fake, not a bug, and it proves nothing about how well a note is followed.
- The model always takes 3 seconds: wait up to 15 for the address. `MODEL_SECONDS=10` before
  `up` makes it slower, to look at the screen while it writes.
- Start waiting for the download before the click.
- The terminal at the top types its text letter by letter, so pictures catch it halfway.
- The PDF proves what is printed; the screen shows the version in another way. Look at both.
