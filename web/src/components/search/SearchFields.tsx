import {
  messageOf,
  type SearchFilters,
  type SearchProfile,
  type SearchProfileIn,
} from '../../api/client'
import { useSources } from '../../api/queries'
import { COUNTRIES } from '../../countries'
import { orNull, splitList } from '../../facts'
import { LANGUAGES } from '../../format'
import { Checkbox, Checkboxes, ListField, Select, TextField } from '../form/Field'
import { MatchCount } from './MatchCount'
import { withWords, WordPicker } from './WordPicker'

type Level = SearchProfileIn['seniority_levels'][number]
type Region = SearchProfileIn['regions'][number]
type Languages = SearchProfileIn['languages']

// By the types of the API: one that it adds does not compile until it is here.
const LEVELS: Record<Level, string> = {
  no_experience: 'No experience',
  junior: 'Junior',
  semi_senior: 'Semi senior',
  senior: 'Senior',
  expert: 'Expert',
}
// Not 'worldwide': nobody lives there, and the API refuses it.
const REGIONS: Record<Exclude<Region, 'worldwide'>, string> = {
  americas: 'Americas',
  north_america: 'North America',
  latam: 'Latin America',
  central_america: 'Central America',
  south_america: 'South America',
  europe: 'Europe',
  emea: 'Europe, Middle East and Africa',
  asia: 'Asia',
  africa: 'Africa',
  oceania: 'Oceania',
}

/** A search profile as its fields need it. */
export type SearchDraft = {
  name: string
  include_keywords: string[]
  /** Written in Any other word, and not added yet. */
  typed: string
  seniority_levels: string[]
  country: string
  regions: string[]
  languages: string[]
  exclude_seniority: string
  exclude_keywords: string
  beginner_keywords: string
  min_tech_match: string
  max_age_days: string
  source_slugs: string[]
  is_default: boolean
}

/** A new one filters nothing but by age, as the one that comes with the app. */
export const searchDraft = (profile: SearchProfile | null): SearchDraft => ({
  name: profile?.name ?? '',
  include_keywords: profile?.include_keywords ?? [],
  typed: '',
  seniority_levels: profile?.seniority_levels ?? [],
  country: profile?.country ?? '',
  regions: profile?.regions ?? [],
  languages: profile?.languages ?? [],
  exclude_seniority: profile?.exclude_seniority.join(', ') ?? '',
  exclude_keywords: profile?.exclude_keywords.join(', ') ?? '',
  beginner_keywords: profile?.beginner_keywords.join(', ') ?? '',
  min_tech_match: String(profile?.min_tech_match ?? ''),
  max_age_days: String(profile?.max_age_days ?? 60),
  source_slugs: profile?.source_slugs ?? [],
  is_default: profile?.is_default ?? false,
})

// What is marked may be a stored value that is no option, so the types only say
// what is expected: the API checks it, and its error goes next to the field.
export const searchBody = (draft: SearchDraft): SearchProfileIn => ({
  name: draft.name,
  include_keywords: marked(withWords(draft.include_keywords, splitList(draft.typed))),
  seniority_levels: marked(draft.seniority_levels) as Level[],
  country: orNull(draft.country),
  regions: marked(draft.regions) as Region[],
  languages: anyAsNull(marked(draft.languages)) as Languages,
  exclude_seniority: splitList(draft.exclude_seniority),
  exclude_keywords: splitList(draft.exclude_keywords),
  beginner_keywords: splitList(draft.beginner_keywords),
  min_tech_match: draft.min_tech_match === '' ? null : Number(draft.min_tech_match),
  max_age_days: Number(draft.max_age_days),
  source_slugs: anyAsNull(marked(draft.source_slugs)),
  is_default: draft.is_default,
})

/** In the same order however they were marked: marking one again changes nothing. */
const marked = (values: string[]) => values.toSorted()

const anyAsNull = (values: string[]) => (values.length === 0 ? null : values)

/** What the profile filters, without what it is called. */
export function filtersOf(draft: SearchDraft): SearchFilters {
  const { name: _name, is_default: _opensWithIt, ...filters } = searchBody(draft)
  return filters
}

/** Whether a profile filters no more than a new one. Its days do not count: every one has them. */
export function isNeutral(profile: SearchProfile): boolean {
  const fresh = searchDraft(null)
  const { name, max_age_days, is_default } = fresh
  const draft = { ...searchDraft(profile), name, max_age_days, is_default }
  return JSON.stringify(searchBody(draft)) === JSON.stringify(searchBody(fresh))
}

/**
 * The options, and what is stored and is none of them, as it is: the API may
 * have stored it, and it filters. Out of sight, it would go on doing so.
 */
function withStored(options: [string, string][], stored: string[]): [string, string][] {
  const others = stored.filter((value) => !options.some(([option]) => option === value))
  return [...options, ...others.map((value): [string, string] => [value, value])]
}

type Props = { draft: SearchDraft; onChange: (fields: Partial<SearchDraft>) => void }

type WordsProps = Props & {
  /** Offer to fetch the postings if there are none: the page has no Check sources. */
  offerSync?: boolean
}

/** What someone is looking for, and from where. */
export function SearchFields({ draft, onChange, offerSync = false }: WordsProps) {
  return (
    <>
      <NameField draft={draft} onChange={onChange} />
      <WordsField draft={draft} onChange={onChange} offerSync={offerSync} />
      <WhereFields draft={draft} onChange={onChange} />
    </>
  )
}

/** What the profile is called. */
export const NameField = ({ draft, onChange: change }: Props) => (
  <TextField
    label="Name"
    name="name"
    value={draft.name}
    // Never only spaces: the browser asks for it, and the API has nothing to refuse.
    onChange={(name) => change({ name: name.trimStart() })}
  />
)

/** The words a posting has to mention, and how many postings they find. */
export const WordsField = ({ draft, onChange: change, offerSync = false }: WordsProps) => (
  <WordPicker
    words={draft.include_keywords}
    onWords={(include_keywords) => change({ include_keywords })}
    typed={draft.typed}
    onTyped={(typed) => change({ typed })}
    counter={<MatchCount filters={filtersOf(draft)} offerSync={offerSync} />}
  />
)

/** Where the postings are for: levels, places and languages. */
export function WhereFields({ draft, onChange: change }: Props) {
  return (
    <>
      <Checkboxes
        label="Levels"
        name="seniority_levels"
        hint="Mark none for any level. A posting that does not say its level is always shown."
        options={withStored(Object.entries(LEVELS), draft.seniority_levels)}
        values={draft.seniority_levels}
        onChange={(seniority_levels) => change({ seniority_levels })}
      />
      <Select
        optional
        label="Country you live in"
        name="country"
        empty="Not set"
        hint="Postings that only take people from other places are left out."
        options={withStored(COUNTRIES, draft.country === '' ? [] : [draft.country])}
        value={draft.country}
        onChange={(country) => change({ country })}
      />
      <Checkboxes
        label="Regions you belong to"
        name="regions"
        hint={
          <>
            Mark them all: your country does not say them, and each source uses its own names.
            From Peru, they are Americas, Latin America and South America.
            {draft.country !== '' && draft.regions.length === 0 && (
              <p className="mt-2 rounded bg-pane px-4 py-3 text-ink">
                With no region marked, postings open to a whole region are left out.
              </p>
            )}
          </>
        }
        options={withStored(Object.entries(REGIONS), draft.regions)}
        values={draft.regions}
        onChange={(regions) => change({ regions })}
      />
      <Checkboxes
        label="Languages of the posting"
        name="languages"
        hint="Mark none for any language."
        options={withStored(Object.entries(LANGUAGES), draft.languages)}
        values={draft.languages}
        onChange={(languages) => change({ languages })}
      />
    </>
  )
}

/** What the user would only start in, which goes to a tab of its own. */
export const ApartFields = ({ draft, onChange: change }: Props) => (
  <fieldset className="space-y-5 border-t border-hover pt-4">
    <legend className="pr-3 font-semibold">Set apart what you would only start in</legend>
    <p className="-mt-5">
      It goes to a tab of its own, Weak. What takes beginners stays in the list. Leave both empty
      to set nothing apart.
    </p>
    <ListField
      optional
      label="Titles in fields where you would start from zero"
      name="beginner_keywords"
      hint="Separated by commas: devops, data engineer."
      value={draft.beginner_keywords}
      onChange={(beginner_keywords) => change({ beginner_keywords })}
    />
    <TextField
      optional
      kind="number"
      min={1}
      max={100}
      label="Technologies in your resume, at least (%)"
      name="min_tech_match"
      hint="Out of those a posting names. With 40, one that names five needs two of yours."
      value={draft.min_tech_match}
      onChange={(min_tech_match) => change({ min_tech_match })}
    />
  </fieldset>
)

/** The rest of a search profile: what narrows a list that is already seen. */
export function MoreSearchFields({
  draft,
  onChange: change,
  opensWithIt,
}: Props & {
  /** Whether it is the default one already. There is always one, so it stays until another is. */
  opensWithIt: boolean
}) {
  const sources = useSources()
  const offered = (sources.data ?? []).map(({ slug, name }): [string, string] => [slug, name])
  return (
    <>
      <fieldset className="space-y-5 border-t border-hover pt-4">
        <legend className="pr-3 font-semibold">Leave out titles that mention</legend>
        <ListField
          optional
          label="Levels or positions"
          name="exclude_seniority"
          hint="Separated by commas, in every language you read: lead, líder, manager."
          value={draft.exclude_seniority}
          onChange={(exclude_seniority) => change({ exclude_seniority })}
        />
        <ListField
          optional
          label="Other words"
          name="exclude_keywords"
          hint="Separated by commas: sales, marketing."
          value={draft.exclude_keywords}
          onChange={(exclude_keywords) => change({ exclude_keywords })}
        />
      </fieldset>
      <ApartFields draft={draft} onChange={change} />
      <TextField
        kind="number"
        min={1}
        max={3650}
        label="Days since it was published"
        name="max_age_days"
        hint="Older postings are left out, unless their source says that they are still open."
        value={draft.max_age_days}
        onChange={(max_age_days) => change({ max_age_days })}
      />
      <Checkboxes
        label="Sources"
        name="source_slugs"
        hint={
          sources.error
            ? `The sources could not be read. ${messageOf(sources.error)}`
            : 'Mark none for all of them.'
        }
        options={withStored(offered, draft.source_slugs)}
        values={draft.source_slugs}
        onChange={(source_slugs) => change({ source_slugs })}
      />
      {opensWithIt ? (
        <p>
          Job Radar opens with this profile. To change it, open another one and mark it there.
        </p>
      ) : (
        <Checkbox
          label="Open Job Radar with this profile"
          checked={draft.is_default}
          onChange={(is_default) => change({ is_default })}
        />
      )}
    </>
  )
}
