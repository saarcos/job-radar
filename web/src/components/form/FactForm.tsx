import { useEffect, useState } from 'react'
import { Link, useBlocker } from 'react-router'

import { ApiError, messageOf, sentence } from '../../api/client'
import { useSaveFacts } from '../../api/queries'
import { Problems } from './Field'

type Props<Draft, Body> = {
  title: string
  /** What the form starts with; later changes to it are ignored. */
  start: Draft
  toBody: (draft: Draft) => Body
  /** Store the body, and return what was stored as a draft. */
  save: (body: Body) => Promise<Draft>
  children: (draft: Draft, change: (fields: Partial<Draft>) => void) => React.ReactNode
}

/**
 * A part of the resume being edited, around the fields of each kind.
 *
 * The draft is never mixed with what the API has: it is sent whole by Save,
 * and leaving with a draft that was not sent asks first.
 */
export function FactForm<Draft, Body>({ title, start, toBody, save, children }: Props<Draft, Body>) {
  const [draft, setDraft] = useState(start)
  const [stored, setStored] = useState(start)
  const { mutate, reset, isPending, isSuccess, error } = useSaveFacts(save)

  // The bodies and not the drafts: an empty bullet is not sent, so it is not
  // a change.
  const unsaved = JSON.stringify(toBody(draft)) !== JSON.stringify(toBody(stored))

  function change(fields: Partial<Draft>) {
    setDraft((before) => ({ ...before, ...fields }))
    // An error is about what was sent, and this is no longer it. Not while it
    // is being sent: reset() would forget that request.
    if (!isPending) reset()
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    mutate(toBody(draft), {
      onSuccess: (after) => {
        setStored(after)
        // What was written meanwhile stays.
        setDraft((now) => (now === draft ? after : now))
      },
    })
  }

  return (
    <form onSubmit={submit} className="h-full overflow-y-auto px-5 py-6 md:px-10">
      <div className="max-w-2xl space-y-5">
        <Link to="/resume" className="inline-block text-muted underline md:hidden">
          Back to the list
        </Link>
        <h2 className="text-2xl font-semibold">{title}</h2>
        <Problems value={error instanceof ApiError ? error.problems : []}>
          {children(draft, change)}
        </Problems>
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="submit"
            disabled={isPending}
            className="rounded bg-scope px-5 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
          >
            {isPending ? 'Saving' : 'Save'}
          </button>
          {isSuccess && !unsaved && (
            <p role="status" className="text-muted">
              Saved
            </p>
          )}
          {error && (
            <p role="alert" className="text-danger">
              Not saved. {explain(error)}
            </p>
          )}
        </div>
      </div>
      <LeaveQuestion unsaved={unsaved} />
    </form>
  )
}

/** The errors with a field are next to it; here, how many, and the others. */
function explain(error: Error): string {
  const problems = error instanceof ApiError ? error.problems : []
  if (problems.length === 0) return messageOf(error)
  const whole = problems.filter(({ field }) => field === '')
  if (whole.length === 0) return `Fields to change: ${problems.length}`
  return whole.map(({ message }) => sentence(message)).join('. ')
}

/** Holds back whoever leaves with unsaved changes until they choose. */
function LeaveQuestion({ unsaved }: { unsaved: boolean }) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && currentLocation.pathname !== nextLocation.pathname,
  )

  // Closing the tab or reloading it: only the browser can ask, in its words.
  useEffect(() => {
    if (!unsaved) return
    const ask = (event: Event) => event.preventDefault()
    window.addEventListener('beforeunload', ask)
    return () => window.removeEventListener('beforeunload', ask)
  }, [unsaved])

  // They may have been saved with the question still open.
  if (blocker.state !== 'blocked' || !unsaved) return null
  return (
    <div
      role="alertdialog"
      aria-labelledby="leave-question"
      className="fixed inset-x-0 bottom-0 flex flex-wrap items-center gap-3 bg-scope px-5 py-3 text-white"
    >
      <p id="leave-question" className="min-w-0 flex-1">
        Your changes are not saved
      </p>
      <button
        type="button"
        onClick={blocker.proceed}
        className="rounded px-3 py-1.5 font-medium hover:bg-white/10"
      >
        Leave without saving
      </button>
      <button
        type="button"
        autoFocus
        onClick={blocker.reset}
        className="rounded bg-white px-3 py-1.5 font-medium text-scope"
      >
        Keep editing
      </button>
    </div>
  )
}
