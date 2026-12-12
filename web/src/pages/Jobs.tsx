import { useState } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router'

import type { JobSummary } from '../api/client'
import { useJobs, useSync } from '../api/queries'
import { Filters } from '../components/Filters'
import { JobList } from '../components/JobList'
import { Radar } from '../components/Radar'
import { SyncButton } from '../components/SyncButton'
import { Toast } from '../components/Toast'
import { searchFor, useFilters } from '../filters'
import { applyMarks, type Marks, useMarks } from '../marks'

type Job = Pick<JobSummary, 'id' | 'title' | 'status'>

/** What the open posting gets from the list around it. */
export type JobsContext = {
  mark: Marks['mark']
  statusOf: Marks['statusOf']
  /** Dismiss a posting and open the next one. */
  dismiss: (job: Job) => void
  /** The end of an address that keeps the filters. */
  search: string
}

/**
 * The postings on the left and the open one on the right, each with its own
 * scroll. On a narrow window, one at a time.
 */
export function Jobs() {
  const filters = useFilters()
  const search = searchFor(filters)
  const navigate = useNavigate()
  const sync = useSync()
  const jobs = useJobs(filters)
  const { mark, statusOf, failure, clearFailure } = useMarks()
  const [dismissed, setDismissed] = useState<{ job: Job; search: string } | null>(null)
  const open = useMatch('/jobs/:id') !== null

  const page = jobs.data && applyMarks(jobs.data, statusOf, filters.status)

  function dismiss(job: Job) {
    const items = page?.items ?? []
    const at = items.findIndex((item) => item.id === job.id)
    const next = at === -1 ? undefined : (items[at + 1] ?? items[at - 1])
    mark(job, 'dismissed')
    setDismissed({ job, search })
    navigate(next ? `/jobs/${next.id}${search}` : `/${search}`)
  }

  function undo(job: Job) {
    mark(job, 'seen')
    navigate(`/jobs/${job.id}${search}`)
  }

  // Nothing to undo once it was undone or could not be stored. Nor in another
  // list: undoing would bring the posting back to one that is not on screen.
  const undoable =
    dismissed?.search === search && statusOf(dismissed.job) === 'dismissed' ? dismissed.job : null

  return (
    <div className="flex h-dvh flex-col">
      <header className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-scope px-5 py-3 text-white">
        <h1 className="flex items-center gap-2.5 text-lg font-semibold">
          <Radar sweeping={sync.isPending} />
          Job Radar
        </h1>
        <Filters />
        <SyncButton sync={sync} />
      </header>
      <div className="flex min-h-0 flex-1">
        <section
          className={`w-full overflow-y-auto bg-pane md:block md:w-104 md:shrink-0 ${open ? 'hidden' : ''}`}
        >
          <JobList
            filters={filters}
            page={page}
            error={jobs.error}
            arrivedAt={jobs.dataUpdatedAt}
          />
        </section>
        <main className={`min-w-0 flex-1 md:block ${open ? '' : 'hidden'}`}>
          <Outlet context={{ mark, statusOf, dismiss, search } satisfies JobsContext} />
        </main>
      </div>
      {failure && (
        <Toast alert onClose={clearFailure}>
          {failure}
        </Toast>
      )}
      {undoable && (
        <Toast
          action={{ label: 'Undo', onClick: () => undo(undoable) }}
          onClose={() => setDismissed(null)}
        >
          Dismissed “{undoable.title}”
        </Toast>
      )}
    </div>
  )
}
