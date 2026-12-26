import type { UseMutationResult } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { useBlocker } from 'react-router'

import { ApiError, messageOf, sentence } from '../../api/client'
import { formAt } from '../../facts'
import { Problems } from './Field'

/** The fields of a form, given what they show and how to change it. */
export type Fields<Draft> = (
  draft: Draft,
  change: (fields: Partial<Draft>) => void,
) => React.ReactNode

type Props<Stored, Draft, Body, Saved extends Stored> = {
  /** What the API has. Only read when the form is opened. */
  stored: Stored
  toDraft: (stored: Stored) => Draft
  /** Given what was saved last too, for a field that is sent only if it changed. */
  toBody: (draft: Draft, last?: Draft) => Body
  /** What saves it, and so what is read again after. */
  saving: UseMutationResult<Saved, Error, Body>
  onSaved?: (saved: Saved) => void
  /** What else there is to do with it, next to Save: some of it waits for the changes to be saved. */
  actions?: (unsaved: boolean) => React.ReactNode
  className?: string
  children: Fields<Draft>
}

type DraftProps<Stored, Draft, Body, Saved extends Stored> = Pick<
  Props<Stored, Draft, Body, Saved>,
  'stored' | 'toDraft' | 'toBody' | 'saving' | 'onSaved'
> & {
  /** What was written while a draft was saved, given what that save changed in it. */
  rebase?: (now: Draft, sent: Draft, saved: Draft) => Draft
}

/**
 * What a form that is saved whole keeps: the draft, never mixed with what the
 * API has, and whether it differs from what was saved last.
 */
export function useDraft<Stored, Draft, Body, Saved extends Stored>({
  stored,
  toDraft,
  toBody,
  saving,
  onSaved,
  rebase = (now) => now,
}: DraftProps<Stored, Draft, Body, Saved>) {
  const [draft, setDraft] = useState(() => toDraft(stored))
  const [last, setLast] = useState(draft)
  const { mutate, reset, isPending } = saving

  // The bodies and not the drafts: an empty bullet is not sent, so it is not
  // a change.
  const unsaved = JSON.stringify(toBody(draft)) !== JSON.stringify(toBody(last))

  function change(fields: Partial<Draft>) {
    setDraft((before) => ({ ...before, ...fields }))
    // An error is about what was sent, and this is no longer it. Not while it
    // is being sent: reset() would forget that request.
    if (!isPending) reset()
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    mutate(toBody(draft, last), {
      onSuccess: (saved) => {
        const after = toDraft(saved)
        setLast(after)
        // What was written meanwhile stays.
        setDraft((now) => (now === draft ? after : rebase(now, draft, after)))
        onSaved?.(saved)
      },
    })
  }

  /** What something else than Save stored in a field, unless the user is writing in it. */
  function take<Key extends keyof Draft>(key: Key, value: Draft[Key]) {
    if (draft[key] !== last[key]) return
    setLast((before) => ({ ...before, [key]: value }))
    setDraft((before) => ({ ...before, [key]: value }))
  }

  return { draft, change, submit, take, unsaved }
}

/**
 * Something the user edits and saves whole, around its fields.
 *
 * The draft is sent whole by Save, and leaving with a draft that was not sent
 * asks first.
 */
export function DraftForm<Stored, Draft, Body, Saved extends Stored>({
  stored,
  toDraft,
  toBody,
  saving,
  onSaved,
  actions,
  className = '',
  children,
}: Props<Stored, Draft, Body, Saved>) {
  const { draft, change, submit, unsaved } = useDraft({ stored, toDraft, toBody, saving, onSaved })
  const { isPending, isSuccess, error } = saving

  return (
    <form onSubmit={submit} className={className}>
      <Problems value={error instanceof ApiError ? error.problems : []}>
        <div className={`min-w-0 ${className}`}>{children(draft, change)}</div>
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
        {actions && <div className="ml-auto">{actions(unsaved)}</div>}
      </div>
      <LeaveQuestion unsaved={unsaved} />
    </form>
  )
}

/** The errors with a field are next to it; here, how many, and the others. */
export function explain(error: Error): string {
  const problems = error instanceof ApiError ? error.problems : []
  if (problems.length === 0) return messageOf(error)
  const whole = problems.filter(({ field }) => field === '')
  if (whole.length === 0) return `Fields to change: ${problems.length}`
  return whole.map(({ message }) => sentence(message)).join('. ')
}

/**
 * Holds back whoever leaves with unsaved changes until they choose: null
 * unless they are leaving.
 */
export function useLeaving(unsaved: boolean) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      unsaved && formAt(currentLocation) !== formAt(nextLocation),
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
  return { leave: blocker.proceed, stay: blocker.reset }
}

/** Asks whoever leaves with unsaved changes, at the foot of the screen. */
export function LeaveQuestion({ unsaved }: { unsaved: boolean }) {
  const leaving = useLeaving(unsaved)
  if (!leaving) return null
  return (
    <div
      role="alertdialog"
      aria-labelledby="leave-question"
      className="fixed inset-x-0 bottom-0 z-10 flex flex-wrap items-center gap-3 bg-scope px-5 py-3 text-white"
    >
      <p id="leave-question" className="min-w-0 flex-1">
        Your changes are not saved
      </p>
      <button
        type="button"
        onClick={leaving.leave}
        className="rounded px-3 py-1.5 font-medium hover:bg-white/10"
      >
        Leave without saving
      </button>
      <button
        type="button"
        autoFocus
        onClick={leaving.stay}
        className="rounded bg-white px-3 py-1.5 font-medium text-scope"
      >
        Keep editing
      </button>
    </div>
  )
}
