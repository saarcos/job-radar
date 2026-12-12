import { Outlet, useMatch } from 'react-router'

import { useSync } from '../api/queries'
import { Filters } from '../components/Filters'
import { JobList } from '../components/JobList'
import { Radar } from '../components/Radar'
import { SyncButton } from '../components/SyncButton'
import { useFilters } from '../filters'

/**
 * The postings on the left and the open one on the right, each with its own
 * scroll. On a narrow window, one at a time.
 */
export function Jobs() {
  const filters = useFilters()
  const sync = useSync()
  const open = useMatch('/jobs/:id') !== null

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
          <JobList filters={filters} />
        </section>
        <main className={`min-w-0 flex-1 overflow-y-auto md:block ${open ? '' : 'hidden'}`}>
          <Outlet />
        </main>
      </div>
    </div>
  )
}
