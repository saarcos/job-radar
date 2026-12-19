import { useEffect, useRef } from 'react'
import { useOutletContext, useParams } from 'react-router'

import { type JobDetail as Job, messageOf } from '../api/client'
import { useJob } from '../api/queries'
import { Columns } from '../components/Columns'
import { Description } from '../components/Description'
import { JobApplication } from '../components/JobApplication'
import { JobResume } from '../components/JobResume'
import { age, day, sourceName, words } from '../format'
import type { JobsContext } from './Jobs'

export function NoJobOpen() {
  return (
    <Columns>
      <p className="p-6">Open a posting to read it here.</p>
    </Columns>
  )
}

export function JobDetail() {
  const { id } = useParams()
  const job = useJob(Number(id))

  if (job.error) {
    return (
      <Columns>
        <p role="alert" className="p-6 text-danger">
          {messageOf(job.error)}
        </p>
      </Columns>
    )
  }
  if (!job.data) {
    return (
      <Columns>
        <p className="p-6">Loading</p>
      </Columns>
    )
  }
  // The key starts each posting afresh: scrolled to the top, and not yet marked.
  return <OpenJob key={job.data.id} job={job.data} now={job.dataUpdatedAt} />
}

function OpenJob({ job, now }: { job: Job; now: number }) {
  const { mark, statusOf, dismiss } = useOutletContext<JobsContext>()
  const status = statusOf(job)

  // Opening it is seeing it. Once per opening: if it cannot be stored, the
  // posting is new again, and trying on every render would never end.
  const marked = useRef(false)
  useEffect(() => {
    if (marked.current) return
    marked.current = true
    // What the user marked, not what came with the posting: one just dismissed
    // may be shown from memory, from when it was new, and would be brought back.
    if (status === 'new') mark(job, 'seen')
  }, [job, status, mark])

  return (
    <Columns>
      <article className="px-5 py-6">
        <h2 className="max-w-3xl text-2xl font-semibold text-balance">{job.title}</h2>
        <p className="mt-1 text-lg text-muted">{job.company}</p>
        {!job.is_open && (
          <p className="mt-4 text-danger">Closed: no source lists this posting anymore.</p>
        )}
        <div className="mt-5 flex flex-wrap gap-3">
          <Listings job={job} />
          {/* With an application it is in no list: there is nothing to dismiss it from. */}
          {!job.application && (
            <button
              type="button"
              onClick={() => (status === 'dismissed' ? mark(job, 'seen') : dismiss(job))}
              className="rounded border border-muted/50 px-4 py-2 font-medium hover:bg-pane"
            >
              {status === 'dismissed' ? 'Restore' : 'Dismiss'}
            </button>
          )}
        </div>
        <Facts job={job} now={now} />
        <JobResume job={job} />
        <JobApplication job={job} />
        <Description text={job.description_md} className="mt-6 border-t border-hover pt-6" />
      </article>
    </Columns>
  )
}

/** A link to each listing, best source first; a source can list it twice. */
function Listings({ job }: { job: Job }) {
  return job.sightings.map((sighting, index) => {
    const before = job.sightings.slice(0, index).filter((s) => s.source === sighting.source)
    return (
      <a
        key={sighting.url}
        href={sighting.url}
        target="_blank"
        rel="noreferrer"
        className={`rounded px-4 py-2 font-medium ${
          index === 0
            ? 'bg-scope text-white hover:bg-scope-light'
            : 'border border-scope/40 text-scope hover:bg-pane'
        }`}
      >
        Open in {sourceName(sighting.source)}
        {before.length > 0 && ` (${before.length + 1})`}
      </a>
    )
  })
}

/** Only what the sources say: most postings have no salary nor seniority. */
function Facts({ job, now }: { job: Job; now: number }) {
  const facts: [string, string | number | null][] = [
    ['Region', job.region_hint],
    ['Work mode', job.remote_modality && words(job.remote_modality)],
    ['Seniority', job.seniority_hint && words(job.seniority_hint)],
    ['Salary', job.salary_raw],
    ['Applicants', job.applications_count],
    ['Posted', job.posted_at && `${day(job.posted_at)}, ${age(job.posted_at, now)} ago`],
    ['Expires', job.expires_at && day(job.expires_at)],
  ]
  return (
    <dl role="group" aria-label="Facts" className="mt-6 flex flex-wrap gap-x-10 gap-y-3">
      {facts.map(
        ([name, value]) =>
          value !== null && (
            <div key={name}>
              <dt className="text-sm text-muted">{name}</dt>
              <dd>{value}</dd>
            </div>
          ),
      )}
    </dl>
  )
}
