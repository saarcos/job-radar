# Why them

A user gets, with their adapted resume, the answer to the form that asks why they are
interested in the company. They edit it, copy it, or have a model write only that again.

## Sub-features

- `why-write` (**driven**): it comes with the resume, and is not in its PDF.
- `why-check` (**driven**): what neither the facts nor the posting say is found in it.
- `why-rewrite` (**driven**): only it is written again, from the reason of the user.
- `why-leave` (**driven**): leaving while it is written loses nothing.
- `why-copy` (**driven**): it is copied from the resume and from the posting.
- `why-cost` (**driven**): Investment has it as `Reasons to apply`, out of the average resume.
- `why-sent` (**driven**): in one that was sent it is only read and copied.
- `why-none`: a resume from before this has it empty, and offers **Write it**.

## How to get to it (user POV)

- Open a posting, then **Adapt resume** or **Open resume**. **Why them** is the last sheet
  before **Save**.
- **Copy why them**, on the posting, under **Open resume** and **Download PDF**.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive why-them`. Its steps:

- **Written.** The box `Why them` has the text of the fake model.
- **Edited.** `I led 99 people.` and `Save`: the 99 is found, next to the box.
- **Only this again.** `Write only this again`, a reason, `Write it`. While it is written,
  `Regenerate` is disabled. The fake model gives back the reason, and the rest of `content` is the same.
- **Left.** Out to the posting and back while it is written: the new text gets there.
- **Copied.** `Copy why them` on the posting, read from the clipboard.
- **Sent.** With an application for version 1, only `Copy` is left, and a POST answers 409.
- **Proof.** `written`, `found`, `asked`, `writing`, `posting`, `investment`, `sent`, and the
  PDF: read its text, the answer is not in it.

## Gotchas

- The reason stays in its box after it is used, to change it for another try.
- The fake model gives back the reason as it came; with none, always the same sentence.
- The clipboard needs a permission in Playwright: the journey grants it.
