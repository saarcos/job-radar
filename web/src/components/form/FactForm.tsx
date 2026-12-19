import { useSaveFacts } from '../../api/queries'
import type { Fields } from './DraftForm'
import { PaneForm } from './PaneForm'

type Props<Stored, Draft, Body> = {
  title: string
  /** What the API has, null if nothing yet. Only read when the form is opened. */
  stored: Stored | null
  toDraft: (stored: Stored | null) => Draft
  toBody: (draft: Draft) => Body
  save: (body: Body) => Promise<Stored>
  children: Fields<Draft>
}

/** A part of the resume that there is only one of. Saving it reads the facts again. */
export function FactForm<Stored, Draft, Body>({ save, ...form }: Props<Stored, Draft, Body>) {
  return <PaneForm {...form} back="/resume" saving={useSaveFacts(save)} />
}
