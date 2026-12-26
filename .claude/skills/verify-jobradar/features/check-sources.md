# Check the sources

Check sources fetches the postings of every enabled source, adds the new ones to the list,
closes those that are gone, and says how many of each.

## Sub-features

- `sync-new` (**driven**): the new postings are listed, and counted.
- `sync-one` (**driven**): while one check runs, another one is refused.
- `sync-again` (**driven**): checking again adds nothing twice.
- `sync-closed`: a posting that its source no longer lists is closed.
- `sync-failed`: a source that fails is named under the header, with the reason.

## How to get to it (user POV)

- **Check sources**, at the top right of Postings.
- The welcome checks them by itself, the first time that a resume is started.
- **Check sources**, under the count of the first search, only while there are no postings.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive check-sources`. Its steps:

- **Check.** The header says `Never checked.`. `getByRole('button', { name: 'Check sources' })
  .click()`, and it says `Checking` for some 2 seconds.
- **Second tab.** In another page, click the same button meanwhile: `A sync is already
  running`.
- **Result.** `Last checked just now: 3 new, 0 closed.`, and three postings of `Synced
  Example` in the list, 23 in all. `/api/sync/runs` has one run, `ok`.
- **Again.** Click it again: `0 new, 0 closed`, and there are still 23.
- **Proof.** `checking`, `checked` and `checked-again`, with the runs stored.

## Gotchas

- The source is a fake that always lists the same three. This does not prove that the real
  ones can be read: that is in `tests/unit/adapters/sources/`.
- The 20 postings of the baseline belong to We Work Remotely, which the testbed does not
  check, so no check closes them.
- `sync-closed` and `sync-failed` cannot be reached here: the fake neither drops a posting nor
  fails. They are in `tests/integration/test_sync_jobs.py`.
- The refusal goes away when the check ends: look at the second tab before the first is done.
