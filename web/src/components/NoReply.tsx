import { Link } from 'react-router'

import type { ApplicationSummary } from '../api/client'
import { useApplications } from '../api/queries'
import { searchFor, useFilters } from '../filters'
import { daysSince } from '../format'
import { Stamp } from './Stamp'

/** How the stamps fell, over and over: they decorate, and say nothing of the status. */
const FELL = [
  { name: 'void', width: 112, right: 2, top: 22, rotate: '-6deg' },
  { name: 'seen', width: 98, right: 6, top: -12, rotate: '8deg' },
  { name: 'ghosted', width: 104, right: 6, top: 12, rotate: '-5deg' },
  { name: 'void', width: 114, right: -4, top: 14, rotate: '6deg' },
  { name: 'seen', width: 100, right: 2, top: -16, rotate: '-10deg' },
  { name: 'ghosted', width: 108, right: 2, top: 10, rotate: '7deg' },
] as const

/**
 * The applications that wait for an answer, and those that the user gave up on.
 * Nothing at all if there are none, or if they could not be read: their page
 * says why.
 */
export function NoReply() {
  const { data: applications = [], dataUpdatedAt } = useApplications()
  const unanswered = applications.filter(
    ({ status }) => status === 'applied' || status === 'ghosted',
  )

  if (unanswered.length === 0) return null
  return (
    <section aria-label="Applications with no reply" className="px-0.5 pt-2 pb-3.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="text-[32px]">No reply</h2>
        <p className="text-muted">
          {unanswered.length} of {applications.length}
        </p>
      </div>
      <p className="mt-0.5 mb-2 text-muted">
        The paper loses focus by the day. Point at one to read it.
      </p>
      <ul className="space-y-[7px]">
        {unanswered.map((application) => (
          <li key={application.id}>
            <Paper application={application} days={daysSince(application.applied_at, dataUpdatedAt)} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function Paper({ application, days }: { application: ApplicationSummary; days: number }) {
  const { id, job_posting_id, title, company } = application
  const search = searchFor(useFilters())
  const { name, width, right, top, rotate } = FELL[id % FELL.length] ?? FELL[0]
  // In focus the first three days, and beyond reading after two months.
  const age = Math.min(Math.max(days - 3, 0) / 62, 1)
  return (
    <Link
      to={`/jobs/${job_posting_id}${search}`}
      className="group grid grid-cols-[52px_minmax(0,1fr)] items-center gap-2 focus-visible:-outline-offset-2"
    >
      <span>Day {days}</span>
      <span
        style={{ '--blur': `${age * 5}px`, '--fade': 1 - age * 0.66 } as React.CSSProperties}
        className="paper relative h-[54px] overflow-hidden bg-pane px-2.5 py-1.5 opacity-(--fade) blur-(--blur) duration-200 ease-[steps(3)] group-hover:opacity-100 group-hover:blur-none group-focus-visible:opacity-100 group-focus-visible:blur-none motion-safe:transition-[filter,opacity]"
      >
        <span className="block truncate font-semibold">{title}</span>
        <span className="block truncate">{company}</span>
        <Stamp name={name} className="absolute bg-rejected" style={{ width, right, top, rotate }} />
      </span>
    </Link>
  )
}
