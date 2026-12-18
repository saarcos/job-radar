import type { UseMutationResult } from '@tanstack/react-query'
import { useId, useState } from 'react'

import { messageOf } from '../../api/client'

type Props = {
  /** What is lost with it: 'this job and its 2 bullets'. */
  what: string
  deleting: UseMutationResult<void, Error, void>
}

/** Deleting cannot be undone, so it asks first. */
export function DeleteButton({ what, deleting: { mutate, isPending, error } }: Props) {
  const [asking, setAsking] = useState(false)
  const question = useId()

  if (!asking) {
    return (
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="rounded px-3 py-2 font-medium text-danger hover:bg-pane"
      >
        Delete
      </button>
    )
  }
  return (
    <div role="alertdialog" aria-labelledby={question} className="text-right">
      <p id={question}>Delete {what}? It cannot be undone.</p>
      <div className="mt-2 flex justify-end gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={() => mutate()}
          className="rounded bg-danger px-3 py-1.5 font-medium text-white disabled:opacity-60"
        >
          Delete it
        </button>
        <button
          type="button"
          autoFocus
          onClick={() => setAsking(false)}
          className="rounded border border-muted/50 px-3 py-1.5 font-medium hover:bg-pane"
        >
          Keep it
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-danger">
          Not deleted. {messageOf(error)}
        </p>
      )}
    </div>
  )
}
