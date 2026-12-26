# Edit the resume

In Resume, a user keeps the facts that every adapted resume is written from: they change each
part, put them in order, delete them, and download all of it as a PDF.

## Sub-features

- `edit-index` (**driven**): the parts are listed, each with its items in order.
- `edit-profile` (**driven**): what is saved is there after a reload.
- `edit-add` (**driven**): a new job, with its bullets, is stored and listed.
- `edit-order` (**driven**): the arrows of the index change the order, and store it at once.
- `edit-skills` (**driven**): skills are written by group, and stored one by one.
- `edit-pdf` (**driven**): Download PDF prints everything that is saved.
- `edit-delete` (**driven**): deleting asks first, and says what is lost.
- `edit-leave` (**driven**): leaving with something not saved asks first.
- `edit-others`: projects, education and certifications. Their forms work as the one of a job,
  with other fields.
- `edit-lacking`: a job or a project with no bullets is marked in the index.
- `edit-stale`: a resume adapted before a change is not compared with the ones after it.

## How to get to it (user POV)

- **Resume**, in the main navigation.
- `/resume/profile`, `/resume/skills`, and `/resume/<part>/<id>` or `/resume/<part>/new`, where
  the part is `experiences`, `projects`, `education` or `certifications`.
- A posting links to what is missing: **Fill in your profile** or **Add a job**.

## Driving it with verify.mjs

Preconditions: the baseline.

Run it whole with `verify.mjs drive edit-resume`. Its steps, where `parts` is
`getByRole('navigation', { name: 'Parts of your resume' })` and each form has the name of its
title, as `getByRole('form', { name: 'Profile' })`:

- **Index.** Click `Resume` in the navigation `Main`. `parts` lists Acme and Globex.
- **Leave.** Change `Headline` in Profile and click `Skills` in `parts`. The alertdialog `Your
  changes are not saved` appears; `Keep editing` goes back, with what was written.
- **Profile.** Click `Save` in the form. It says `Saved`, and after a reload the headline is the
  new one, as in `/api/facts`.
- **Add.** Click `Add a job` in `parts`, fill the form `New job` and `Save`. The address becomes
  `/resume/experiences/3`, the form is now `Edit job`, and Initech is in `parts`.
- **Order.** `parts.getByRole('button', { name: 'Move Initech up' }).click()`. It goes from last to
  second, there and in `/api/facts`, with no Save.
- **Skills.** `Add a group`, fill `Title of group 3` and `Skills of group 3`, and `Save`.
  `/api/facts` has Docker and Git, both in Tools.
- **PDF.** Click `Download PDF` in `parts`. The file is kept as `resume.pdf`.
- **Delete.** In Initech, `Delete`. The alertdialog says `Delete this job and its 2 bullets?`;
  after `Delete it`, the address is `/resume` and there are two jobs.
- **Proof.** `index`, `leaving`, `job`, `skills`, `deleting` and `deleted`, with the facts stored
  after each change, and `resume.pdf`. Open the PDF: it has the new headline, Initech second, and
  Tools.

## Gotchas

- `Download PDF` prints what is saved, not what is being written.
- A new item goes last, whatever its dates are. The PDF keeps the order of the index.
- `Add a job` is a link in the index and a button in the welcome.
- The arrows of the index store at once, and those inside a form only with its `Save`.
- With only one item in a part there are no arrows.
- `edit-stale` needs an adapted resume written before the change, and another one after.
