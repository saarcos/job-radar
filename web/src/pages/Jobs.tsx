import { useState } from 'react'
import { Outlet, useMatch, useNavigate } from 'react-router'

import type { JobSummary } from '../api/client'
import { useJobs, useSync } from '../api/queries'
import { Filters } from '../components/Filters'
import { Header } from '../components/Header'
import { COLUMNS } from '../components/Columns'
import { JobCount, JobList } from '../components/JobList'
import { Scene } from '../components/Scene'
import { SyncButton, SyncFailures } from '../components/SyncButton'
import { Toast } from '../components/Toast'
import { REPLIES, type Reply } from '../evaluator'
import { searchFor, useFilters } from '../filters'
import { applyMarks, type Marks, useMarks } from '../marks'

type Job = Pick<JobSummary, 'id' | 'title' | 'status'>

/** What the open posting gets from the list around it. */
export type JobsContext = {
  mark: Marks['mark']
  statusOf: Marks['statusOf']
  /** Dismiss a posting and open the next one. */
  dismiss: (job: Job) => void
  /** Have the evaluator reply to what the user just did. */
  say: (what: keyof typeof REPLIES) => void
  /** The end of an address that keeps the filters. */
  search: string
  /** Whether it is known that the list has nothing to choose from. */
  empty: boolean
}

/**
 * The postings on the left and, next to them, the open one or the search profile
 * being edited. They go over the scene, each with its own scroll: the page has
 * none. Only for a wide window, since the relay is on trial.
 */
export function Jobs() {
  const filters = useFilters()
  const search = searchFor(filters)
  const navigate = useNavigate()
  const sync = useSync()
  const jobs = useJobs(filters)
  const { mark, statusOf, failure, clearFailure } = useMarks()
  const [dismissed, setDismissed] = useState<{ job: Job; search: string } | null>(null)
  const [reply, setReply] = useState<Reply | null>(null)
  const open = useMatch('/jobs/:id')?.params.id
  const nothingOpen = useMatch('/') !== null

  const page = jobs.data && applyMarks(jobs.data, statusOf, filters.status)
  const empty = jobs.error !== null || page?.items.length === 0

  const say: JobsContext['say'] = (what) => setReply({ says: REPLIES[what] })

  function dismiss(job: Job) {
    const items = page?.items ?? []
    const at = items.findIndex((item) => item.id === job.id)
    const next = at === -1 ? undefined : (items[at + 1] ?? items[at - 1])
    mark(job, 'dismissed')
    setDismissed({ job, search })
    say('dismissed')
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
    <div data-theme="relay" className="flex h-dvh flex-col">
      <Header page="Postings">
        <SyncButton sync={sync} />
      </Header>
      <SyncFailures />
      <div className="relative min-h-0 flex-1 overflow-hidden">
        <Scene posting={open} silent={nothingOpen} statusOf={statusOf} reply={reply} />
        <div className={`absolute inset-0 bottom-2 ${COLUMNS}`}>
          <section
            aria-label="List of postings"
            className="mt-[180px] flex min-h-0 flex-col border-2 border-line bg-scope"
          >
            <div className="border-b-2 border-line px-3 pt-2">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-4xl leading-none max-[1365px]:text-3xl max-[1365px]:leading-none">
                  Postings
                </h2>
                {page && <JobCount page={page} />}
              </div>
              <Filters />
            </div>
            <JobList
              filters={filters}
              page={page}
              error={jobs.error}
              arrivedAt={jobs.dataUpdatedAt}
            />
          </section>
          <Outlet
            context={{ mark, statusOf, dismiss, say, search, empty } satisfies JobsContext}
          />
        </div>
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
