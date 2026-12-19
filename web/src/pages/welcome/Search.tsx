import { Link } from 'react-router'

import { saveSearchProfile, type SearchProfile, type SearchProfileIn } from '../../api/client'
import { LISTS, PROFILES, useSave } from '../../api/queries'
import { DraftForm } from '../../components/form/DraftForm'
import { searchBody, searchDraft, SearchFields } from '../../components/search/SearchFields'
import { StepTitle } from './StepTitle'

// The app opens with it. The one that comes with the app stays, to see everything.
const toDraft = (stored: SearchProfile | null) =>
  stored ? searchDraft(stored) : { ...searchDraft(null), name: 'My search', is_default: true }

/** The first search of the user: what postings to show them, out of all there are. */
export function Search({ onSaved }: { onSaved: () => void }) {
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
      <DraftForm
        stored={null}
        toDraft={toDraft}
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
        {(draft, change) => <SearchFields draft={draft} onChange={change} />}
      </DraftForm>
    </div>
  )
}
