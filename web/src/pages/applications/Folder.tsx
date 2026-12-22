import { Link, useSearchParams } from 'react-router'

import type { ApplicationSummary } from '../../api/client'
import { type Outcome, OUTCOMES } from '../../outcomes'
import styles from '../Applications.module.css'
import { Sheet } from './Sheet'

const TABS: readonly Outcome[] = ['Waiting', 'Answered', 'Ignored']

/** What an empty tab says. */
const NOTHING: Record<Outcome, string> = {
  Waiting: 'Nothing is waiting.',
  Answered: 'No replies yet.',
  Ignored: 'None marked as ghosted.',
}

/** Where a key of the keyboard goes from a tab, by position. */
const KEYS: Record<string, (at: number) => number> = {
  ArrowRight: (at) => (at + 1) % TABS.length,
  ArrowLeft: (at) => (at + TABS.length - 1) % TABS.length,
  Home: () => 0,
  End: () => TABS.length - 1,
}

/** The tab in the address, its only home; one that makes no sense is the first. */
function useTab() {
  const [params, setParams] = useSearchParams()
  const open = TABS.find((tab) => tab.toLowerCase() === params.get('tab')) ?? 'Waiting'
  const go = (tab: Outcome) =>
    // In place: Back leaves the folder, and does not go through its tabs.
    setParams(tab === 'Waiting' ? {} : { tab: tab.toLowerCase() }, { replace: true })
  return [open, go] as const
}

type Props = {
  /** Every application, the latest first; undefined while the folder is closed. */
  applications: ApplicationSummary[] | undefined
  /** When they were read, to count the days from. */
  now: number
  /** What it shows while it is closed. */
  children: React.ReactNode
}

/** The folder of the applications, with a tab for each thing that became of them. */
export function Folder({ applications, now, children }: Props) {
  const [open, go] = useTab()
  const of = (tab: Outcome) =>
    applications?.filter(({ status }) => OUTCOMES[status] === tab) ?? []

  return (
    <main className={`paper ${styles.folder}`}>
      <div
        role="tablist"
        aria-label="Applications by reply"
        className={styles.tabs}
        onKeyDown={(event) => {
          const to = KEYS[event.key]?.(TABS.indexOf(open))
          const tab = to === undefined ? undefined : TABS[to]
          if (to === undefined || !tab) return
          event.preventDefault()
          go(tab)
          event.currentTarget.querySelectorAll('button')[to]?.focus()
        }}
      >
        {TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            id={`tab-${tab}`}
            aria-selected={tab === open}
            aria-controls="sheets"
            tabIndex={tab === open ? 0 : -1}
            disabled={!applications}
            onClick={() => go(tab)}
            className={styles.tab}
          >
            <span className={styles.name}>
              {tab}
              {applications && <b>{of(tab).length}</b>}
            </span>
          </button>
        ))}
      </div>
      <div className={styles.body}>
        {applications && (
          <div className="flex shrink-0 items-baseline justify-between gap-4 pr-2 pb-2 pl-[26px]">
            <h2 className="text-4xl">Applications</h2>
            <p className="font-bold">{applications.length} sent</p>
          </div>
        )}
        <div
          role="tabpanel"
          id="sheets"
          aria-labelledby={`tab-${open}`}
          className="flex min-h-0 flex-1 flex-col"
        >
          {applications ? (
            // Another tab starts at its first sheet.
            <Inside
              key={open}
              tab={open}
              applications={of(open)}
              none={applications.length === 0}
              now={now}
            />
          ) : (
            children
          )}
        </div>
      </div>
    </main>
  )
}

type InsideProps = {
  tab: Outcome
  /** Those of the tab. */
  applications: ApplicationSummary[]
  /** Whether there are none in any tab. */
  none: boolean
  now: number
}

function Inside({ tab, applications, none, now }: InsideProps) {
  if (none) {
    return (
      <p className={styles.empty}>
        No applications yet.{' '}
        <Link to="/" className="underline">
          Open a posting
        </Link>{' '}
        and press Mark as applied.
      </p>
    )
  }
  if (applications.length === 0) {
    return <p className="mt-3 ml-[26px] font-bold">{NOTHING[tab]}</p>
  }
  return (
    <ul aria-label={tab} className={styles.sheets}>
      {applications.map((application, index) => (
        <Sheet
          key={application.id}
          application={application}
          at={index}
          last={index === applications.length - 1}
          now={now}
        />
      ))}
    </ul>
  )
}
