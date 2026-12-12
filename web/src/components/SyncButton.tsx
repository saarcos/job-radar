import { messageOf, type SyncRun, type SyncSummary } from '../api/client'
import { useRuns, useSync } from '../api/queries'
import { age, sourceName } from '../format'

/** The button, what the last sync did, and the sources that failed in it. */
export function SyncButton({ sync }: { sync: ReturnType<typeof useSync> }) {
  const runs = useRuns()
  const latest = latestPerSource(runs.data ?? [])
  const failed = latest.filter((run) => run.status === 'failed')

  return (
    <div className="ml-auto text-right">
      <div className="flex items-center justify-end gap-3">
        <p role="status" className="text-white/75">
          {sync.error
            ? messageOf(sync.error)
            : sync.data
              ? changes(sync.data)
              : runs.data && lastSync(latest, runs.dataUpdatedAt)}
        </p>
        <button
          type="button"
          disabled={sync.isPending}
          onClick={() => sync.mutate()}
          className="rounded bg-blip px-4 py-1.5 font-medium text-scope hover:brightness-105 disabled:opacity-60"
        >
          {sync.isPending ? 'Syncing' : 'Sync'}
        </button>
      </div>
      {failed.map((run) => (
        <p key={run.source} className="mt-1 text-sm text-failure">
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

function lastSync(latest: SyncRun[], now: number): string {
  const finished = latest.flatMap((run) => run.finished_at ?? []).sort()
  const last = finished.at(-1)
  return last ? `Synced ${age(last, now)} ago` : 'Never synced'
}

function changes({ new_postings, closed_postings, orphans_closed }: SyncSummary): string {
  return `${new_postings} new, ${closed_postings + orphans_closed} closed`
}
