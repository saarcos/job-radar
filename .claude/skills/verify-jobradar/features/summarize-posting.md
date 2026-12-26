# Summarize a posting

A user has a model read an open posting, and gets the work, what it asks for and its
conditions on the terminal over the original text. The summary stays until the text changes.

## Sub-features

- `summary-offer` (**driven**): the terminal says how many words there are, and offers to read
  them. No model is asked before that.
- `summary-read` (**driven**): Summarize shows the summary, also if another posting was opened
  meanwhile.
- `summary-keep` (**driven**): it is there after a reload, at no cost.
- `summary-change` (**driven**): if the text of the posting changes, the offer is back.
- `summary-cost` (**driven**): Investment has a row for the summaries.
- `summary-fail`: why it could not be read, and the button again.
- `summary-no-key`: without the key of its model, how to set it, and no button.
- `summary-no-text`: a posting with no text has no terminal.

## How to get to it (user POV)

- Open a posting and press **Summarize**, over **Copy of original posting**.
- **Investment**, in the main navigation, for the cost.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive summarize-posting`. Its steps, inside
`getByRole('region', { name: 'Summary' })`:

- **Offer.** The status says `n words. I can read them for you, on your key.`, and
  `/api/spend` has no calls.
- **Read.** `getByRole('button', { name: 'Summarize' }).click()`. The status says
  `Reading. Try to look busy.` and the button is disabled, for some 3 seconds. Opening
  `Example 1` offers to read that one; back in `Example 0`, the summary arrives.
- **Keep.** After a reload it is still there, with one call in `/api/spend`.
- **Change.** `hiresIn` puts a sentence before its text, as a sync would, and after a reload
  the button is back.
- **Cost.** In Investment, the row `Summaries` says `$0.01`.
- **Proof.** `offer`, `reading`, `summary`, `changed` and `investment`.

## Gotchas

- The fake model says the same of every posting: it proves nothing about how well a model
  reads one.
- The terminal types its offer letter by letter, so pictures catch it halfway. The summary
  is shown at once.
- There are two terminals on the screen. The one at the top right speaks of the resume.
