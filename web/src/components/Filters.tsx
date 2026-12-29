import { Link, useNavigate } from 'react-router'

import type { Apart, JobStatus } from '../api/client'
import { useProfiles } from '../api/queries'
import { formOfProfile, searchFor, useFilters } from '../filters'

type Tab = { label: string; status?: JobStatus; apart?: Apart }

const TABS: Tab[] = [
  { label: 'All' },
  { label: 'New', status: 'new' },
  { label: 'Seen', status: 'seen' },
  { label: 'Dismissed', status: 'dismissed' },
]

/** What hires only in other places: only for a profile that says where the user is. */
const ABROAD: Tab = { label: 'Abroad', apart: 'elsewhere' }

/** What the user would only start in: only for a profile that says what that is. */
const WEAK: Tab = { label: 'Weak match', apart: 'weak' }

/** The option for the postings sent from LinkedIn: no profile, whose options are numbers. */
const HANDPICKED = 'handpicked'

/** The option that is none: it leads to the form of a new profile. */
const ADD = 'add'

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

  const placed = shown && (shown.country !== null || shown.regions.length > 0)
  const picky = shown && (shown.min_tech_match !== null || shown.beginner_keywords.length > 0)
  const tabs = [
    ...TABS,
    ...(picky || filters.apart === 'weak' ? [WEAK] : []),
    ...(placed || filters.apart === 'elsewhere' ? [ABROAD] : []),
  ]

  return (
    <>
      <div className="mt-1.5 flex items-center gap-3.5">
        <select
          aria-label="Profile"
          className="h-8.5 min-w-0 flex-1 border-2 border-[#7f856f] bg-scope-light px-2"
          value={selected ?? ''}
          onChange={({ target: { value } }) =>
            navigate(
              value === ADD
                ? `/searches/new${searchFor(filters)}`
                : `/${searchFor(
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
          <option value={ADD}>+ Add a profile</option>
        </select>
        {shown && (
          <Link
            to={formOfProfile(shown.id, filters)}
            aria-label="Edit profile"
            className="py-1 underline"
          >
            Edit
          </Link>
        )}
      </div>
      <nav aria-label="Status" className="mt-0.5 flex justify-between gap-2">
        {tabs.map(({ label, status, apart }) => (
          <Link
            key={label}
            to={`/${searchFor({ ...filters, status, apart })}`}
            aria-current={
              filters.status === status && filters.apart === apart ? 'page' : undefined
            }
            className="flex min-h-8 items-center decoration-[3px] underline-offset-[6px] hover:underline aria-[current]:underline"
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}
