import { useId, useState } from 'react'
import { Link } from 'react-router'

import {
  ApiError,
  saveSearchProfile,
  type SearchProfile,
  type SearchProfileIn,
  type WordSuggestions,
} from '../../api/client'
import { LISTS, PROFILES, useSave, useSuggestions, useSyncing } from '../../api/queries'
import { explain, useDraft, useLeaving } from '../../components/form/DraftForm'
import { Problems } from '../../components/form/Field'
import { KEY, PROBLEM, SHEET } from '../../components/office/paper'
import { StepTitle } from '../../components/office/StepTitle'
import { useCount } from '../../components/search/MatchCount'
import {
  ApartFields,
  filtersOf,
  NameField,
  searchBody,
  searchDraft,
  WhereFields,
  WordsField,
} from '../../components/search/SearchFields'
import { aboutCount, LEAVING, SEARCH } from './lines'
import { Office } from './Office'

// The app opens with it. The one that comes with the app stays, to see everything.
// What the resume says comes marked; its technologies do not: they let in too much.
const toDraft = (suggestions: WordSuggestions | undefined) => (stored: SearchProfile | null) =>
  stored
    ? searchDraft(stored)
    : {
        ...searchDraft(null),
        name: 'My search',
        is_default: true,
        include_keywords: suggestions ? marked(suggestions) : [],
      }

const marked = ({ titles, roles }: WordSuggestions) => [
  ...titles,
  ...roles.filter((role) => role.marked).flatMap((role) => role.words),
]

/** The office as the search sees it: the resume is stored, and only its length of duct is left. */
type SearchOfficeProps = {
  says: string
  /** Whether the search is stored too. */
  done?: boolean
  leaving?: Parameters<typeof Office>[0]['leaving']
  children: React.ReactNode
}

function SearchOffice({ says, done = false, leaving, children }: SearchOfficeProps) {
  const bar = useId()
  return (
    <Office
      says={says}
      evaluator={done ? 'Result: rejected.' : 'File evaluated in 0.4 seconds.'}
      bar={{
        says: done ? 'Resume saved. Search saved.' : 'Resume saved. One search to go.',
        id: bar,
      }}
      laid={{ count: done ? 7 : 6, fresh: done }}
      exit={done ? undefined : 'Your resume stays saved. You will see every posting.'}
      leaving={leaving}
    >
      {children}
    </Office>
  )
}

/** The first search of the user: what postings to show them, out of all there are. */
export function Search() {
  const suggestions = useSuggestions()
  // It starts with what they offer marked: not before they come. Its title
  // comes with it, and takes the focus then.
  if (suggestions.isPending) {
    return (
      <SearchOffice says={SEARCH.words}>
        <p className={SHEET}>Loading</p>
      </SearchOffice>
    )
  }
  return <SearchForm suggestions={suggestions.data} />
}

function SearchForm({ suggestions }: { suggestions: WordSuggestions | undefined }) {
  const [saved, setSaved] = useState<SearchProfile | null>(null)
  const saving = useSave(
    (body: SearchProfileIn) => saveSearchProfile(null, body),
    [PROFILES, LISTS],
  )
  const { draft, change, submit, unsaved } = useDraft({
    stored: null,
    toDraft: toDraft(suggestions),
    toBody: searchBody,
    saving,
    onSaved: setSaved,
  })
  const leaving = useLeaving(unsaved)
  const count = useCount(filtersOf(draft))
  const fetching = useSyncing()
  const { isPending, error } = saving

  if (saved) {
    const matching = count.data && count.data.total > 0 ? count.data : undefined
    return (
      <SearchOffice says={SEARCH.saved} done>
        <section className={SHEET}>
          <StepTitle>Your search is saved</StepTitle>
          <p className="mt-2.5 max-w-[62ch] text-[15px]">
            Job Radar opens with {saved.name}
            {matching ? `: ${matching.matching} of ${matching.total} postings match.` : '.'}
          </p>
          <p className="mt-[18px]">
            <Link to="/" className={`${KEY} min-h-10 px-[18px] pb-0.5 hover:bg-[#8d9685]`}>
              Open it now
            </Link>
          </p>
        </section>
      </SearchOffice>
    )
  }

  const says = leaving ? LEAVING.search : aboutCount(count.data, draft.include_keywords, fetching)
  return (
    <SearchOffice says={says} leaving={leaving && { about: LEAVING.searchLost, ...leaving }}>
      <form onSubmit={submit}>
        <Problems value={error instanceof ApiError ? error.problems : []}>
          <section className={SHEET}>
            <StepTitle>What are you looking for?</StepTitle>
            <p className="mt-2.5 max-w-[62ch] text-[15px]">
              Your resume is saved. Now, the postings to show you: leave empty what does not matter
              to you. You can change it whenever you want, next to the postings.
            </p>
            <div className="mt-[18px]">
              <NameField draft={draft} onChange={change} />
            </div>
          </section>
          <section className={`${SHEET} mt-[15px]`}>
            <WordsField draft={draft} onChange={change} offerSync />
          </section>
          <section aria-label="From where" className={`${SHEET} mt-[15px] space-y-5`}>
            <WhereFields draft={draft} onChange={change} />
            <ApartFields draft={draft} onChange={change} />
            <div className="flex flex-wrap items-center gap-4 border-t-2 border-sheet-ink pt-[18px]">
              <button
                type="submit"
                disabled={isPending}
                className={`${KEY} min-h-[46px] min-w-[150px] px-[18px] pb-0.5`}
              >
                {isPending ? 'Saving' : 'Save'}
              </button>
              {error && (
                <p role="alert" className={`${PROBLEM} mt-0`}>
                  Not saved. {explain(error)}
                </p>
              )}
            </div>
          </section>
        </Problems>
      </form>
    </SearchOffice>
  )
}
