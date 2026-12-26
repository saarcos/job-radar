# Track an application

A user records that they applied and with which resume, follows what became of it in
Applications, and can delete it.

## Sub-features

- `apply-mark` (**driven**): Mark as applied records it and takes the posting out of the list.
- `apply-resume` (**driven**): the resume that was sent is recorded, and can no longer change.
- `apply-folder` (**driven**): it is in Waiting, Answered or Ignored, by its status.
- `apply-status` (**driven**): its status and notes are saved, and its history grows.
- `apply-delete` (**driven**): deleting it brings the posting back to the list.
- `apply-ghosted`: with the status Ghosted, it is in Ignored.
- `apply-empty`: with none, Applications says how to start.

## How to get to it (user POV)

- Open a posting and press **Mark as applied**, at its foot. **Resume sent**, in the section
  Application, is chosen before.
- **Applications**, in the main navigation; the title of a sheet opens its posting.
- `/applications?tab=answered` and `/applications?tab=ignored`.

## Driving it with verify.mjs

Preconditions: the baseline, and one adapted resume for `Example 0`. The journey asks the API
for it, as writing it is of [Adapt a resume](./adapt-resume.md).

Run it whole with `verify.mjs drive track-application`. Its steps, where `application` is
`getByRole('region', { name: 'Application' })`:

- **Apply.** `application.getByRole('combobox', { name: 'Resume sent' }).selectOption('1')`, and
  `getByRole('button', { name: 'Mark as applied' }).click()`. The button says `Marked as
  applied`, `Example 0` leaves the list, and `/api/applications` has it with version 1.
- **Folder.** In Applications, the tabpanel `Waiting` has one item, with `Example 0`.
- **Sent resume.** `getByRole('link', { name: 'Version 1' }).click()`. It says that it was
  sent, and the textbox `Headline` is disabled.
- **Status.** From its sheet, open the posting, choose `Interview` in the combobox `Status`,
  fill `Notes`, and `application.getByRole('button', { name: 'Save' }).click()`. It says
  `Saved`, the list `History` has two items, and the tab `Answered` has it.
- **Delete.** `Delete`, and then `Delete it`, both in `application`. `Mark as applied` is back,
  the posting is in the list, and `/api/applications` is empty.
- **Proof.** `applied`, `waiting`, `closed-resume`, `interview`, `answered` and `deleted`, with
  the application stored after each change.

## Gotchas

- With an application, a posting is in no list, not even in Dismissed. It is opened from
  Applications.
- `Resume sent` is empty until the posting has an adapted resume. Applying without one is
  allowed, and its sheet says `Not recorded`.
- The section Application may be below what is seen: a picture does not always show it, and
  the `.aria.yaml` does.
- An application of today says `Waiting 0 days`. The paper wears out with the days, which
  cannot be seen here: `applied_at` is not set from the screen.
