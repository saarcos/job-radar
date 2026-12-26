import { useModel } from '../../api/queries'
import { KEY, NOTICE, OUTLINED, PROBLEM, SHEET } from '../../components/office/paper'
import { StepTitle } from '../../components/office/StepTitle'

type Props = {
  title: string
  /** What the model gets, up to the verb: the user has to know before it is. */
  sent: string
  /** What the button does, and what it says meanwhile. */
  action: { label: string; pending: string }
  /** Whether the model is being asked, which may cost money. */
  pending: boolean
  /** What went wrong, when it is said on the sheet and not by the terminal. */
  problem?: string
  problemId: string
  onSubmit: () => void
  onBack: () => void
  children: React.ReactNode
}

/** A form that a model turns into a draft of the user's resume. */
export function AskModel({
  title,
  sent,
  action,
  pending,
  problem,
  problemId,
  onSubmit,
  onBack,
  children,
}: Props) {
  const model = useModel('import')

  function submit(event: React.FormEvent) {
    event.preventDefault()
    onSubmit()
  }

  return (
    <form onSubmit={submit} className={SHEET}>
      <StepTitle>{title}</StepTitle>
      {children}
      <p className={NOTICE}>
        {model.data?.local ? (
          <>
            <b>
              {sent} read by {model.data.name}
            </b>
            , on your own computer, and costs nothing.
          </>
        ) : (
          <>
            <b>
              {sent} sent to {model.data?.name ?? 'the model'}
            </b>
            , the one set in <code>.env</code>, and the call is charged to your key.
          </>
        )}{' '}
        Nothing is stored until you review it.
      </p>
      {pending && <p className="mt-3.5">A model is reading it: this can take a minute.</p>}
      {problem && (
        <p role="alert" id={problemId} className={PROBLEM}>
          {problem}
        </p>
      )}
      <div className="mt-5 flex items-end gap-4">
        <button
          type="button"
          disabled={pending}
          onClick={onBack}
          className={`${OUTLINED} min-h-10 px-[18px] pb-0.5`}
        >
          Back
        </button>
        <button type="submit" disabled={pending} className={`${KEY} min-h-10 px-[18px] pb-0.5`}>
          {pending ? action.pending : action.label}
        </button>
      </div>
    </form>
  )
}
