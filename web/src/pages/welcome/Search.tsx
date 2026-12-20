import { Link } from 'react-router'

import {
  saveSearchProfile,
  type SearchProfile,
  type SearchProfileIn,
  type WordSuggestions,
} from '../../api/client'
import { LISTS, PROFILES, useSave, useSuggestions } from '../../api/queries'
import { DraftForm } from '../../components/form/DraftForm'
import { searchBody, searchDraft, SearchFields } from '../../components/search/SearchFields'
import { StepTitle } from './StepTitle'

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

/** The first search of the user: what postings to show them, out of all there are. */
export function Search({ onSaved }: { onSaved: () => void }) {
  const suggestions = useSuggestions()
  const saving = useSave(
    (body: SearchProfileIn) => saveSearchProfile(null, body),
    [PROFILES, LISTS],
  )
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <StepTitle>What are you looking for?</StepTitle>
        <p>
          Your resume is saved. Now, the postings to show you: leave empty what does not matter
          to you. You can change it whenever you want, next to the postings.
        </p>
      </div>
      {/* It starts with what they offer marked: not before they come. */}
      {suggestions.isPending ? (
        <p className="text-muted">Loading</p>
      ) : (
        <DraftForm
          stored={null}
          toDraft={toDraft(suggestions.data)}
          toBody={searchBody}
          saving={saving}
          onSaved={onSaved}
          actions={() => (
            <Link to="/" className="text-scope underline">
              Skip for now
            </Link>
          )}
          className="space-y-5"
        >
          {(draft, change) => <SearchFields draft={draft} onChange={change} offerSync />}
        </DraftForm>
      )}
    </div>
  )
}
