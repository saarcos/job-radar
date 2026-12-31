import { deleteSearchProfile, messageOf, saveSearchProfile } from '../../api/client'
import { LISTS, PROFILES, useProfiles } from '../../api/queries'
import { Columns } from '../../components/Columns'
import { ItemForm } from '../../components/form/ItemForm'
import {
  MoreSearchFields,
  searchBody,
  searchDraft,
  SearchFields,
} from '../../components/search/SearchFields'
import { formOfProfile, searchFor, useFilters } from '../../filters'

/** A search profile being edited, next to the postings it shows. */
export function SearchProfileForm() {
  const { data: profiles, error } = useProfiles()
  const filters = useFilters()

  if (!profiles) {
    return (
      <Columns>
        <p role={error ? 'alert' : undefined} className={`p-6 ${error ? 'text-danger' : ''}`}>
          {error ? messageOf(error) : 'Loading'}
        </p>
      </Columns>
    )
  }
  return (
    <Columns>
      <ItemForm
        name="search profile"
        items={profiles}
        addressOf={(id) => formOfProfile(id, filters)}
        back={`/${searchFor(filters)}`}
        // The list of the one that was deleted is gone with it.
        afterDeleting={`/${searchFor({ status: filters.status, source: filters.source })}`}
        toDraft={searchDraft}
        toBody={searchBody}
        save={saveSearchProfile}
        remove={deleteSearchProfile}
        whatIsLost={({ is_default }) => (is_default ? null : 'this search profile')}
        readFrom={PROFILES}
        alsoChanges={[LISTS]}
      >
        {(draft, change, stored) => (
          <>
            <SearchFields draft={draft} onChange={change} />
            <MoreSearchFields
              draft={draft}
              onChange={change}
              opensWithIt={stored?.is_default ?? false}
            />
          </>
        )}
      </ItemForm>
    </Columns>
  )
}
