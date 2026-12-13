import { NavLink } from 'react-router'

import { type Filters, type JobPage, type JobSummary, messageOf } from '../api/client'
import { useRuns } from '../api/queries'
import { searchFor } from '../filters'
import { age } from '../format'

type Props = {
  filters: Filters
  /** With the user's marks applied; undefined until it arrives. */
  page: JobPage | undefined
  error: Error | null
  /** When the page arrived: the ages are counted up to then. */
  arrivedAt: number
}

export function JobList({ filters, page, error, arrivedAt }: Props) {
  const runs = useRuns()

  if (error) return <Message alert>{messageOf(error)}</Message>
  if (!page) return <Message>Loading</Message>

  const { items, total } = page
  if (items.length === 0) {
    if (runs.data?.length === 0) {
      return <Message>No postings yet. Press Sync to fetch them.</Message>
    }
    const which = filters.status ? `${filters.status} postings` : 'postings'
    return <Message>No {which} match this profile.</Message>
  }
  return (
    <>
      <p className="px-5 pt-4 pb-2 text-sm text-muted">{count(items.length, total)}</p>
      <ul aria-label="Postings">
        {items.map((job) => (
          <li key={job.id}>
            <Row job={job} search={searchFor(filters)} now={arrivedAt} />
          </li>
        ))}
      </ul>
    </>
  )
}

function count(shown: number, total: number): string {
  if (shown < total) return `Showing ${shown} of ${total} postings`
  return total === 1 ? '1 posting' : `${total} postings`
}

function Row({ job, search, now }: { job: JobSummary; search: string; now: number }) {
  const isNew = job.status === 'new'
  return (
    <NavLink
      to={`/jobs/${job.id}${search}`}
      className="relative block py-2.5 pr-5 pl-8 hover:bg-hover aria-[current]:bg-white"
    >
      {isNew && (
        <span className="absolute top-[17px] left-3.5 size-2 rounded-full bg-blip ring-1 ring-blip-edge">
          <span className="sr-only">New</span>
        </span>
      )}
      <span className="flex items-baseline justify-between gap-3">
        <span className={isNew ? 'font-semibold' : ''}>{job.title}</span>
        {job.posted_at && (
          <span className="shrink-0 text-sm text-muted">{age(job.posted_at, now)}</span>
        )}
      </span>
      <span className="flex justify-between gap-3 text-sm text-muted">
        <span>{job.company}</span>
        <span className="truncate">{job.region_hint}</span>
      </span>
    </NavLink>
  )
}

function Message({ children, alert }: { children: React.ReactNode; alert?: boolean }) {
  return (
    <p role={alert ? 'alert' : undefined} className={`p-5 ${alert ? 'text-danger' : 'text-muted'}`}>
      {children}
    </p>
  )
}
