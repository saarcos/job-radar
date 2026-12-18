import { Link } from 'react-router'

import { useSaveFacts } from '../../api/queries'
import { DraftForm, type Fields } from './DraftForm'

export type { Fields }

type Props<Stored, Draft, Body> = {
  title: string
  /** What the API has, null if nothing yet. Only read when the form is opened. */
  stored: Stored | null
  toDraft: (stored: Stored | null) => Draft
  toBody: (draft: Draft) => Body
  save: (body: Body) => Promise<Stored>
  onSaved?: (stored: Stored) => void
  /** Something else to do with it, next to Save. */
  action?: React.ReactNode
  children: Fields<Draft>
}

/** A part of the resume being edited, around the fields of each kind. Saving it reads the facts again. */
export function FactForm<Stored, Draft, Body>({
  title,
  save,
  action,
  ...form
}: Props<Stored, Draft, Body>) {
  const saving = useSaveFacts(save)
  return (
    <div className="h-full overflow-y-auto px-5 py-6 md:px-10">
      <div className="max-w-2xl space-y-5">
        <Link to="/resume" className="inline-block text-muted underline md:hidden">
          Back to the list
        </Link>
        <h2 className="text-2xl font-semibold">{title}</h2>
        <DraftForm
          {...form}
          saving={saving}
          actions={action ? () => action : undefined}
          className="space-y-5"
        />
      </div>
    </div>
  )
}
