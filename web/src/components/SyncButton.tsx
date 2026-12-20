import { messageOf, type SyncRun, type SyncSummary } from '../api/client'
import { useRuns, useSync } from '../api/queries'
import { age, clock, sourceName } from '../format'

/** The button, and what the last sync did. */
export function SyncButton({ sync }: { sync: ReturnType<typeof useSync> }) {
  const runs = useRuns()
  const last = latestPerSource(runs.data ?? [])
    .flatMap((run) => run.finished_at ?? [])
    .sort()
    .at(-1)
  // "A sync is already running" is true until that one ends.
  const outdated = last !== undefined && Date.parse(last) > sync.submittedAt

  return (
    <div className="ml-auto flex items-center gap-6">
      <p className="text-right text-muted">
        {/* Whatever the time is, but the time is right. Out of the status: it
            would be announced every minute. */}
        {runs.data && <span>{`Night shift, ${clock(runs.dataUpdatedAt)}. `}</span>}
        <span role="status">
          {sync.error && !outdated
            ? messageOf(sync.error)
            : runs.data && lastCheck(last, runs.dataUpdatedAt, sync.data)}
        </span>
      </p>
      <button
        type="button"
        disabled={sync.isPending}
        onClick={() => sync.mutate()}
        className="metal min-h-8.5 shrink-0 px-4 pb-px"
      >
        {sync.isPending ? 'Checking' : 'Check sources'}
      </button>
    </div>
  )
}

/** The sources that failed in their last sync, and why. */
export function SyncFailures() {
  const runs = useRuns()
  const failed = latestPerSource(runs.data ?? []).filter((run) => run.status === 'failed')
  if (failed.length === 0) return null
  return (
    <div className="shrink-0 border-b-2 border-line bg-scope px-4 py-1.5 text-failure">
      {failed.map((run) => (
        <p key={run.source}>
          {sourceName(run.source)} failed: {run.error}
        </p>
      ))}
    </div>
  )
}

// Runs come newest first. One still running says nothing yet.
function latestPerSource(runs: SyncRun[]): SyncRun[] {
  const latest = new Map<string, SyncRun>()
  for (const run of runs) {
    if (run.status !== 'running' && !latest.has(run.source)) latest.set(run.source, run)
  }
  return [...latest.values()]
}

function lastCheck(last: string | undefined, now: number, summary?: SyncSummary): string {
  if (last === undefined) return 'Never checked.'
  const when = now - Date.parse(last) < 60_000 ? 'just now' : `${age(last, now)} ago`
  return `Last checked ${when}${summary ? `: ${changes(summary)}` : ''}.`
}

function changes({ new_postings, closed_postings, orphans_closed }: SyncSummary): string {
  return `${new_postings} new, ${closed_postings + orphans_closed} closed`
}
