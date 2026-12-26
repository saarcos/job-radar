# Search profiles

A search profile is the filter of the list: words, levels, country and regions, languages, and
what to leave out. A user makes several, changes them next to the postings they show, and
chooses which one Job Radar opens with. With a country, the postings open to the whole world
say whether they seem to take the user.

## Sub-features

- `search-add` (**driven**): a new profile is stored, chosen, and changes the list.
- `search-count` (**driven**): it says how many postings it would show before it is saved.
- `search-leave` (**driven**): leaving with something not saved asks first.
- `search-region` (**driven**): what its source limits to other places is not listed.
- `search-marks` (**driven**): **Open to you**, **Maybe only** and **Says no**, in that order,
  with the ones that say nothing after the first.
- `search-sentence` (**driven**): the sentence behind the mark is highlighted in the posting.
- `search-line` (**driven**): with no such sentence, the location line is highlighted.
- `search-hide-no` (**driven**): Hide “Says no” leaves those out.
- `search-leave-out` (**driven**): titles that mention a word are not listed.
- `search-default` (**driven**): Job Radar opens with the profile marked, which has no Delete.
- `search-delete` (**driven**): deleting asks first, and goes to the default one.
- `search-roles`: By role adds every spelling, and From your resume its titles.
- `search-others`: levels, languages, days since it was published, and sources.

## How to get to it (user POV)

- **Edit**, next to the selector of profiles above the list.
- **+ Add a profile**, the last option of that selector.
- `/searches/new`, or `/searches/3?profile=3` for the one with id 3.
- The first one is made at the end of [The first resume](./first-resume.md).

## Driving it with verify.mjs

Preconditions: the baseline, and five postings whose source says where they hire. The journey
prepares them with `hiresIn()`: `Example 10` for the Americas, `Example 1` in the United States
or remote, `Example 2` remote in the USA with a sentence that requires it, `Example 3` only for
the US, and `Example 4` remote in the USA with nothing else.

Run it whole with `verify.mjs drive search-profiles`. Its steps, where `profile` is
`getByRole('combobox', { name: 'Profile' })`:

- **Add.** `profile.selectOption({ label: '+ Add a profile' })`. Fill `Name`, and `Any other word`
  with `engineer`, and `Add`. `getByTestId('count')` says fewer than 20 of 20; after `Save`, the
  address is `/searches/3?profile=3` and the list has that many.
- **Leave.** Take out the word with `Remove engineer` and choose another profile. The alertdialog
  `Your changes are not saved` appears; `Keep editing` stays.
- **Place.** Choose `EC` in `Country you live in`, mark `Americas`, `Latin America` and `South
  America`, and `Save`. There are 19: without `Example 3`, the first one `Example 10` with `Open
  to you`, and the last three `Example 1` with `Maybe only: United States`, and `Example 2` and
  `Example 4` with `Says no: United States`.
- **Sentence.** Open `Example 2`: `getByRole('article').locator('mark')` is the sentence.
- **Line.** Open `Example 4`: the mark is `Remote - USA`, from the line `Headquarters:`.
- **Hide.** Click the checkbox `Hide “Says no”`. There are 17, without `Example 2`
  nor `Example 4`.
- **Leave out.** Back in `Edit profile`, fill `Other words` with `sales` and `Save`. No Sales
  Manager is left, on the screen nor in `/api/jobs?profile_id=3`.
- **Default.** Check `Open Job Radar with this profile` and `Save`. `Delete` goes away, and
  opening `/` shows this profile.
- **Delete.** Edit `Ten words`, `Delete`, and `Delete it`. The list is now that of the default
  one, and `/api/search-profiles` has two.
- **Proof.** `new`, `leaving`, `marks`, `sentence`, `line`, `hidden`, `default` and `deleted`,
  with what each profile lists and the profiles stored.

## Gotchas

- Only a posting that its source opens to the whole world has a mark. The testbed never says
  it, so without `hiresIn()` none appears, whatever the country.
- The regions are not deduced from the country: with none marked, what is open to a whole region
  is left out.
- `Hide “Says no”` is only there with a country, and is kept in the address (`hide=no`), not in
  the profile. It changes a moment after the click, so `check()` fails: `click()`, and then
  wait for `toBeChecked()`.
- The count comes a moment after the last change. Until then it says the one before.
- The one that Job Radar opens with cannot be deleted: mark another one first.
- The long marks are cut in the list, as `Maybe only: United St…`, and are whole in its title.
- The rules read the text and can be wrong. This proves that a mark is shown, not that it is
  right: that is in `tests/unit/domain/test_places.py`.
