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

/** Which postings to list. Changing it closes the open one, which may not be there. */
export function Filters() {
  const filters = useFilters()
  const navigate = useNavigate()
  const { data: profiles = [] } = useProfiles()
  const selected = filters.profile ?? profiles.find((profile) => profile.is_default)?.id
  const shown = profiles.find((profile) => profile.id === selected)

  return (
    <>
      <select
        aria-label="Profile"
        className="max-w-56 rounded bg-scope-light px-2 py-1.5 text-white"
        value={selected ?? ''}
        onChange={(event) =>
          navigate(`/${searchFor({ ...filters, profile: Number(event.target.value) })}`)
        }
      >
        {/* A profile in the address that does not exist selects nothing. */}
        {!shown && <option value={selected ?? ''} />}
        {profiles.map((profile) => (
          <option key={profile.id} value={profile.id}>
            {profile.name}
          </option>
        ))}
      </select>
      {shown && (
        <Link
          to={formOfProfile(shown.id, filters)}
          className="text-white/75 underline hover:text-white"
        >
          Edit profile
        </Link>
      )}
      <Link
        to={`/searches/new${searchFor(filters)}`}
        className="text-white/75 underline hover:text-white"
      >
        Add a profile
      </Link>
      <nav aria-label="Status" className="flex gap-1">
        {TABS.map(({ label, status }) => (
          <Link
            key={label}
            to={`/${searchFor({ ...filters, status })}`}
            aria-current={filters.status === status ? 'page' : undefined}
            className="rounded px-3 py-1.5 text-white/75 hover:text-white aria-[current]:bg-white aria-[current]:font-medium aria-[current]:text-scope"
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}
