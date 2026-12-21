import { useSaveFacts } from '../../api/queries'
import type { Fields } from '../../components/form/DraftForm'
import { SheetForm } from '../../components/office/SheetForm'

type Props<Stored, Draft, Body> = {
  title: string
  /** What the terminal advises about it. */
  says: string
  /** What the API has, null if nothing yet. Only read when the form is opened. */
  stored: Stored | null
  toDraft: (stored: Stored | null) => Draft
  toBody: (draft: Draft) => Body
  save: (body: Body) => Promise<Stored>
  children: Fields<Draft>
}

/** A part of the resume that there is only one of. Saving it reads the facts again. */
export function FactForm<Stored, Draft, Body>({ save, ...form }: Props<Stored, Draft, Body>) {
  return <SheetForm {...form} saving={useSaveFacts(save)} />
}
