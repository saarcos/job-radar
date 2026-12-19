import { type FactsDraft, messageOf } from '../../api/client'
import { useDraftFacts, useModel } from '../../api/queries'
import { LeaveQuestion } from '../../components/form/DraftForm'
import { StepTitle } from './StepTitle'

type Props = {
  title: string
  /** What is sent to the model: the user has to know before it is. */
  sent: string
  /** What the button does, and what it says meanwhile. */
  action: { label: string; pending: string }
  /** Ask the model, which costs money. */
  ask: () => Promise<FactsDraft>
  onDraft: (draft: FactsDraft) => void
  onBack: () => void
  /** Whether leaving would lose something. Leaving while it is asked always does. */
  unsaved?: boolean
  children: React.ReactNode
}

/** A form that a model turns into a draft of the user's resume. */
export function AskModel({
  title,
  sent,
  action,
  ask,
  onDraft,
  onBack,
  unsaved = false,
  children,
}: Props) {
  const model = useModel()
  const { mutate, isPending, error } = useDraftFacts(ask)

  function submit(event: React.FormEvent) {
    event.preventDefault()
    mutate(undefined, { onSuccess: onDraft })
  }

  return (
    <form onSubmit={submit} className="space-y-5">
      <StepTitle>{title}</StepTitle>
      {children}
      <p className="text-sm">
        {sent} sent to {model.data?.name ?? 'the model'}, the one set in <code>.env</code>, and
        the call is charged to your key. Nothing is stored until you review it.
      </p>
      {isPending && (
        <p className="text-sm text-muted">A model is reading it: this can take a minute.</p>
      )}
      {error && (
        <p role="alert" className="text-danger">
          {messageOf(error)}
        </p>
      )}
      <div className="flex gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={onBack}
          className="rounded border border-muted/50 px-5 py-2 font-medium hover:bg-pane disabled:opacity-60"
        >
          Back
        </button>
        <button
          type="submit"
          disabled={isPending}
          className="rounded bg-scope px-5 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
        >
          {isPending ? action.pending : action.label}
        </button>
      </div>
      <LeaveQuestion unsaved={unsaved || isPending} />
    </form>
  )
}
