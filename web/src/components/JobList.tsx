import { Link, NavLink } from 'react-router'

import { type JobPage, type JobSummary, messageOf } from '../api/client'
import { useProfiles, useRuns } from '../api/queries'
import { formOfProfile, type ListFilters, searchFor, setsApart } from '../filters'
import { age, placeText, sourceName } from '../format'

type Props = {
  filters: ListFilters
  /** With the user's marks applied; undefined until it arrives. */
  page: JobPage | undefined
  error: Error | null
  /** When the page arrived: the ages are counted up to then. */
  arrivedAt: number
}

/** The list, for a link that leads to it. */
export const LIST = 'postings'

/** Take the keyboard to the first posting, without opening it. */
export function goToList() {
  const first = document.getElementById(LIST)?.querySelector('a')
  // Marked for whoever comes with the mouse too, or nothing would seem to happen.
  first?.focus({ focusVisible: true })
}

export function JobList({ filters, page, error, arrivedAt }: Props) {
  const runs = useRuns()
  const { data: profiles = [] } = useProfiles()

  if (error) return <Message alert>{messageOf(error)}</Message>
  if (!page) return <Message>Loading</Message>
  if (page.items.length === 0 && filters.handpicked) {
    return (
      <Message>
        {filters.status
          ? `No ${filters.status} postings sent from LinkedIn.`
          : 'Nothing sent from LinkedIn yet.'}
      </Message>
    )
  }
  if (page.items.length === 0) {
    if (runs.data?.length === 0) {
      return <Message>No postings yet. Press Check sources to fetch them.</Message>
    }
    if (filters.source !== undefined) {
      return (
        <Message>
          Nothing from {sourceName(filters.source)} in this list.{' '}
          <Link to={`/${searchFor({ ...filters, source: undefined })}`} className="underline">
            Show all sources
          </Link>
        </Message>
      )
    }
    if (filters.apart === 'elsewhere') {
      return <Message>Nobody abroad offers to help you move.</Message>
    }
    if (filters.apart === 'weak') {
      const profile = profiles.find(({ id, is_default }) =>
        filters.profile === undefined ? is_default : id === filters.profile,
      )
      if (!profile || setsApart(profile)) return <Message>No weak matches.</Message>
      return (
        <Message>
          Nothing is set apart yet. This tab is for what you would only start in.{' '}
          <Link to={formOfProfile(profile.id, filters)} className="underline">
            Choose what goes here
          </Link>
        </Message>
      )
    }
    const which = filters.status ? `${filters.status} postings` : 'postings'
    return <Message>No {which} match this profile.</Message>
  }
  return (
    <ul
      id={LIST}
      aria-label="Postings"
      className="min-h-0 flex-1 overflow-y-scroll overscroll-contain [scrollbar-width:thin]"
    >
      {page.items.map((job) => (
        <li key={job.id} className="border-b border-[#9c9d87]">
          <Row job={job} search={searchFor(filters)} now={arrivedAt} />
        </li>
      ))}
    </ul>
  )
}

/** How many there are. Every one of them has been evaluated, according to the evaluator. */
export function JobCount({ page: { items, total } }: { page: JobPage }) {
  if (total === 0) return null
  return (
    <p className="text-right text-muted max-[1365px]:text-[13px]">
      {items.length < total
        ? `Showing ${items.length} of ${total} postings`
        : `${total.toLocaleString('en')}, all evaluated`}
    </p>
  )
}

function Row({ job, search, now }: { job: JobSummary; search: string; now: number }) {
  return (
    <NavLink
      to={`/jobs/${job.id}${search}`}
      title={job.title}
      className="relative block py-1 pr-3 pl-7 hover:bg-pane focus-visible:-outline-offset-2 aria-[current]:bg-sheet-ink aria-[current]:text-sheet aria-[current]:outline-sheet"
    >
      {job.status === 'new' && (
        <span className="absolute top-2.5 left-2.5 size-2 bg-rejected">
          <span className="sr-only">New</span>
        </span>
      )}
      <span className="flex justify-between gap-3">
        <span className="truncate font-semibold">{job.title}</span>
        {job.posted_at && <span className="shrink-0">{age(job.posted_at, now)}</span>}
      </span>
      <span className="flex justify-between gap-3 text-[13px]">
        <span className="max-w-3/5 shrink-0 truncate">{job.company}</span>
        <span title={whatItAsks(job)} className="truncate">
          {whatItAsks(job)}
        </span>
      </span>
    </NavLink>
  )
}

/** The years of experience and the place, as far as it says. */
const whatItAsks = ({ years, place, region_hint }: JobSummary) =>
  [years && `${years}+ yrs`, place ? placeText(place) : region_hint].filter(Boolean).join(' · ')

function Message({ children, alert }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className={`p-3 ${alert ? 'text-danger' : 'text-muted'}`}>
      {children}
    </p>
  )
}
