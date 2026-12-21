import { useEffect, useState } from 'react'

import type { SearchFilters } from '../../api/client'
import { useMatching, useSync, useSyncing } from '../../api/queries'
import { explain } from '../form/DraftForm'
import { SyncFailures } from '../SyncButton'

type Props = {
  filters: SearchFilters
  /**
   * Offer to fetch the postings if there are none. Not where the page already
   * has Check sources.
   */
  offerSync?: boolean
}

/**
 * How many postings the filters show, out of all, before they are saved. It
 * stays in sight while the words are chosen, and counts again a moment after
 * the last change.
 */
export function MatchCount({ filters, offerSync = false }: Props) {
  const { data, error, isFetching } = useCount(filters)
  const syncing = useSyncing()
  const sync = useSync()

  let says: React.ReactNode
  let tone = ''
  if (error && !isFetching) {
    says = `Not counted. ${explain(error)}`
  } else if (!data) {
    says = 'Counting postings'
  } else if (data.total === 0) {
    says = syncing ? 'Fetching postings' : offerSync ? 'No postings yet.' : NONE
  } else {
    const { matching, total } = data
    tone = matching === 0 ? 'text-[#eeb3c0]' : ''
    says = (
      <>
        <span className={`text-[42px] leading-[34px] ${isFetching ? 'opacity-50' : ''}`}>
          {matching}
        </span>{' '}
        of {total} postings match
      </>
    )
  }

  const shown = data && data.total > 0 ? data.matching / data.total : 0
  return (
    // At the very top of what scrolls, over its padding if it has one.
    <div className="sticky top-[calc(var(--scroll-pad,0px)*-1)] z-10 border-[3px] border-metal bg-[#10160f] px-3.5 py-2 font-screen text-[23px] leading-none text-[#cfe8c6]">
      <div className="flex items-center justify-between gap-4">
        <p role="status" data-testid="count" className={`flex items-baseline gap-2.5 ${tone}`}>
          {says}
        </p>
        {data && data.total > 0 && (
          <span aria-hidden="true" className="h-[18px] w-52 shrink border-2 border-metal p-0.5">
            <span
              className="block h-full bg-[repeating-linear-gradient(90deg,#cfe8c6_0_5px,transparent_5px_7px)]"
              style={{ width: `${Math.round(shown * 1000) / 10}%` }}
            />
          </span>
        )}
      </div>
      {offerSync && data?.total === 0 && !syncing && (
        <div className="mt-2 font-office text-sm">
          <SyncFailures />
          <button
            type="button"
            onClick={() => sync.mutate()}
            className="mt-2 rounded border border-current px-3 py-1 font-medium"
          >
            Check sources
          </button>
        </div>
      )}
    </div>
  )
}

const NONE = 'No postings yet. Check sources fetches them.'

/**
 * How many postings the filters show, counted a moment after they stop
 * changing. Whatever else reads it reads the same count.
 */
export const useCount = (filters: SearchFilters) => useMatching(useSettled(filters, 300))

/** The value as it was a moment ago, once it stopped changing. */
function useSettled<T>(value: T, ms: number): T {
  const key = JSON.stringify(value)
  const [settled, setSettled] = useState(key)
  useEffect(() => {
    const timer = setTimeout(() => setSettled(key), ms)
    return () => clearTimeout(timer)
  }, [key, ms])
  return JSON.parse(settled) as T
}
