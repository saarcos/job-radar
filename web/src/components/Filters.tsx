import { Link, useNavigate } from 'react-router'

import type { JobStatus } from '../api/client'
import { useProfiles } from '../api/queries'
import { formOfProfile, searchFor, useFilters } from '../filters'

const TABS: { label: string; status?: JobStatus }[] = [
  { label: 'All' },
  { label: 'New', status: 'new' },
  { label: 'Seen', status: 'seen' },
  { label: 'Dismissed', status: 'dismissed' },
]

/** The option for the postings sent from LinkedIn: no profile, whose options are numbers. */
const HANDPICKED = 'handpicked'

/** Which postings to list. Changing it closes the open one, which may not be there. */
export function Filters() {
  const filters = useFilters()
  const navigate = useNavigate()
  const { data: profiles = [] } = useProfiles()
  const { handpicked, status: tab } = filters
  const selected = handpicked
    ? HANDPICKED
    : (filters.profile ?? profiles.find((profile) => profile.is_default)?.id)
  const shown = profiles.find((profile) => profile.id === selected)

  return (
    <>
      <div className="mt-1 flex justify-between gap-3">
        {shown && (
          <Link to={formOfProfile(shown.id, filters)} className="py-1 underline">
            Edit profile
          </Link>
        )}
        <Link to={`/searches/new${searchFor(filters)}`} className="ml-auto py-1 underline">
          Add a profile
        </Link>
      </div>
      <select
        aria-label="Profile"
        className="mt-0.5 h-8.5 w-full border-2 border-[#7f856f] bg-scope-light px-2"
        value={selected ?? ''}
        onChange={({ target: { value } }) =>
          navigate(
            `/${searchFor(
              value === HANDPICKED
                ? { handpicked: true, status: tab }
                : { profile: Number(value), status: tab },
            )}`,
          )
        }
      >
        {/* A profile in the address that does not exist selects nothing. */}
        {!shown && !handpicked && <option value={selected ?? ''} />}
        {profiles.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name}
          </option>
        ))}
        <option value={HANDPICKED}>Sent from LinkedIn</option>
      </select>
      <nav aria-label="Status" className="mt-0.5 flex justify-between gap-2">
        {TABS.map(({ label, status }) => (
          <Link
            key={label}
            to={`/${searchFor({ ...filters, status })}`}
            aria-current={filters.status === status ? 'page' : undefined}
            className="flex min-h-8 items-center decoration-[3px] underline-offset-[6px] hover:underline aria-[current]:underline"
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}
