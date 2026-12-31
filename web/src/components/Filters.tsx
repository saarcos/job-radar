import { Link, useNavigate } from 'react-router'

import type { Apart, JobStatus } from '../api/client'
import { useProfiles } from '../api/queries'
import { formOfProfile, searchFor, useFilters } from '../filters'
import { sourceName } from '../format'

type Tab = { label: string; status?: JobStatus; apart?: Apart }

const TABS: Tab[] = [
  { label: 'All' },
  { label: 'New', status: 'new' },
  { label: 'Seen', status: 'seen' },
  { label: 'Dismissed', status: 'dismissed' },
]

/** What hires only in other places: only for a profile that says where the user is. */
const ABROAD: Tab = { label: 'Abroad', apart: 'elsewhere' }

/** What the user would only start in. There while a profile sets nothing apart, to say how. */
const WEAK: Tab = { label: 'Weak', apart: 'weak' }

/** The option for the postings sent from LinkedIn: no profile, whose options are numbers. */
const HANDPICKED = 'handpicked'

/** The option that is none: it leads to the form of a new profile. */
const ADD = 'add'

const SELECT = 'h-8.5 min-w-0 border-2 border-[#55584a] bg-white px-1'

type Props = {
  /** How many postings each source has in this list; undefined until it arrives. */
  counts: Map<string, number> | undefined
}

/** Which postings to list. Changing it closes the open one, which may not be there. */
export function Filters({ counts }: Props) {
  const filters = useFilters()
  const navigate = useNavigate()
  const { data: profiles = [] } = useProfiles()
  const { handpicked, status: tab, source } = filters
  const selected = handpicked
    ? HANDPICKED
    : (filters.profile ?? profiles.find((profile) => profile.is_default)?.id)
  const shown = profiles.find((profile) => profile.id === selected)

  const placed = shown && (shown.country !== null || shown.regions.length > 0)
  const tabs = [
    ...TABS,
    // No profile filters what was sent from LinkedIn.
    ...(handpicked ? [] : [WEAK]),
    ...(placed || filters.apart === 'elsewhere' ? [ABROAD] : []),
  ]

  return (
    <>
      <div className="mt-1.5 flex items-center gap-2.5">
        <select
          aria-label="Profile"
          className={`${SELECT} flex-1`}
          value={selected ?? ''}
          onChange={({ target: { value } }) =>
            navigate(
              value === ADD
                ? `/searches/new${searchFor(filters)}`
                : `/${searchFor(
                    value === HANDPICKED
                      ? { handpicked: true, status: tab }
                      : { profile: Number(value), status: tab, source },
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
        {!handpicked && (
          <select
            aria-label="Source"
            className={`${SELECT} flex-[1.15]`}
            value={source ?? ''}
            onChange={({ target: { value } }) =>
              navigate(`/${searchFor({ ...filters, source: value || undefined })}`)
            }
          >
            <option value="">All sources</option>
            {optionsOf(counts, source).map(([slug, name]) => (
              <option key={slug} value={slug}>
                {counts ? `${name} (${counts.get(slug) ?? 0})` : name}
              </option>
            ))}
          </select>
        )}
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
      <nav aria-label="Status" className="mt-1 flex justify-between gap-1.5">
        {tabs.map(({ label, status, apart }) => (
          <Link
            key={label}
            to={`/${searchFor({ ...filters, status, apart })}`}
            aria-current={
              filters.status === status && filters.apart === apart ? 'page' : undefined
            }
            className="flex min-h-8 items-center border-y-4 border-transparent hover:border-b-pane aria-[current]:border-b-ink aria-[current]:font-bold"
          >
            {label}
          </Link>
        ))}
      </nav>
    </>
  )
}

/** The sources with something in the list, and the chosen one even with nothing, by name. */
const optionsOf = (counts: Props['counts'], chosen: string | undefined): [string, string][] =>
  [...new Set([...(counts?.keys() ?? []), ...(chosen === undefined ? [] : [chosen])])]
    .map((slug): [string, string] => [slug, sourceName(slug)])
    .toSorted(([, one], [, other]) => one.localeCompare(other))
