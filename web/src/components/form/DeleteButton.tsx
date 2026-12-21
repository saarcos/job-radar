import type { UseMutationResult } from '@tanstack/react-query'
import { useEffect, useId, useRef, useState } from 'react'

import { messageOf } from '../../api/client'

type Props = {
  /** What is lost with it: 'this job and its 2 bullets'. */
  what: string
  deleting: UseMutationResult<void, Error, void>
}

/**
 * Deleting cannot be undone, so it asks first.
 *
 * On the paper of the office it goes at the end of a row that wraps: what it
 * asks takes a line of its own.
 */
export function DeleteButton({ what, deleting: { mutate, isPending, error } }: Props) {
  const [asking, setAsking] = useState(false)
  const question = useId()
  const button = useRef<HTMLButtonElement>(null)
  // Whoever kept it goes on from where they were.
  const kept = useRef(false)
  useEffect(() => {
    if (!asking && kept.current) button.current?.focus()
  }, [asking])

  function keep() {
    kept.current = true
    setAsking(false)
  }

  if (!asking) {
    return (
      <button
        ref={button}
        type="button"
        onClick={() => setAsking(true)}
        className="rounded px-3 py-2 font-medium text-danger hover:bg-pane office:ml-auto office:px-1 office:font-bold office:underline office:underline-offset-[3px]"
      >
        Delete
      </button>
    )
  }
  return (
    <div
      role="alertdialog"
      aria-labelledby={question}
      onKeyDown={(event) => event.key === 'Escape' && !isPending && keep()}
      className="text-right office:mt-4 office:basis-full office:border-[3px] office:border-sheet-ink office:bg-[#b4b59c] office:px-[18px] office:pt-3.5 office:pb-4 office:text-left"
    >
      <p id={question}>Delete {what}? It cannot be undone.</p>
      <div className="mt-2 flex justify-end gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={() => mutate()}
          className="rounded bg-danger px-3 py-1.5 font-medium text-white disabled:opacity-60 office:min-h-10 office:border-2 office:border-sheet-ink office:bg-transparent office:px-[18px] office:pt-0 office:pb-0.5 office:font-bold office:text-sheet-ink office:enabled:hover:bg-[#c5c5ae]"
        >
          Delete it
        </button>
        <button
          type="button"
          autoFocus
          onClick={keep}
          className="rounded border border-muted/50 px-3 py-1.5 font-medium hover:bg-pane office:min-h-10 office:border-0 office:bg-[#7f8878] office:px-[18px] office:pt-0 office:pb-0.5 office:font-bold office:text-[#0f110c] office:shadow-[inset_0_3px_0_#98a190,inset_0_-4px_0_#454c40] office:hover:bg-[#8d9685] office:active:shadow-[inset_0_4px_0_#454c40,inset_0_-3px_0_#98a190]"
        >
          Keep it
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-danger office:font-bold office:before:content-['!_']">
          Not deleted. {messageOf(error)}
        </p>
      )}
    </div>
  )
}
