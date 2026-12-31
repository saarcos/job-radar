# Triage postings

The list of postings lets a user read what came in, put aside what they do not want, get it
back, and see only what a search profile matches.

## Sub-features

- `triage-open` (**driven**): opening a new posting shows it and makes it seen.
- `triage-tabs` (**driven**): All, New, Seen and Dismissed list what their name says.
- `triage-abroad`: Abroad, only for a profile with a country or regions, lists what
  hires elsewhere and helps to move. Its tests are in `tests/integration/test_jobs_api.py`.
- `triage-dismiss` (**driven**): Dismiss takes it out of the list and opens the next one.
- `triage-undo` (**driven**): Undo, in the notice at the foot, brings it back.
- `triage-restore` (**driven**): Restore, on a dismissed posting, brings it back later.
- `triage-profile` (**driven**): another profile lists only the postings it matches.
- `triage-source` (**driven**): another source lists only its postings, and stays chosen.

## How to get to it (user POV)

- Open Job Radar: with a resume stored, it starts here.
- **Postings**, in the main navigation.
- An address with the posting or the filters in it, such as `/jobs/1` or `/?status=seen`.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive triage-postings`. Its steps:

- **Open.** Click a new posting: `posting(page, 0).click()`. The `article` says `Example 0`,
  its row loses `New`, and `/api/jobs/1` has `status: seen`.
- **Tabs.** Go to a list: `openTab(page, 'Seen')`. `Example 0` is in Seen and not in New.
- **Dismiss.** `getByRole('button', { name: 'Dismiss' }).click()`. Its row goes, and the
  `article` is now `Example 1`.
- **Undo.** `getByRole('button', { name: 'Undo' }).click()`. The row is back and open.
- **Restore.** Dismiss it, reload, open it from Dismissed, and
  `getByRole('button', { name: 'Restore' }).click()`. It leaves Dismissed and is in All.
- **Profile.** `getByRole('combobox', { name: 'Profile' }).selectOption({ label: 'Ten words' })`.
  The address has `profile=2`, and there are as many rows as `/api/jobs?profile_id=2` says.
- **Source.** It has a journey of its own, `verify.mjs drive filter-source`: it presses **Check
  sources**, as the seed has only We Work Remotely, and chooses in
  `getByRole('combobox', { name: 'Source' })`.
- **Proof.** `list`, `open`, `dismissed`, `restored` and `filtered`, with the status stored
  after opening and after dismissing.

## Gotchas

- The list changes before the API answers. Read the status with a retry, or reload.
- A posting is seen once it has loaded: leaving sooner is not opening it.
- `Example 1` is also the start of `Example 10`. `posting()` looks for the whole number.
- While a list loads it is empty. Wait for a row that should be there before checking that
  another one is not.
- The marks of place need a profile with a country: they are in
  [Search profiles](./search-profiles.md).
