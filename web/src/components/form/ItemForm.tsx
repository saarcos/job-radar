import type { QueryKey } from '@tanstack/react-query'
import { useLocation, useNavigate, useParams } from 'react-router'

import { useSave } from '../../api/queries'
import { formAt } from '../../facts'
import { NotFound } from '../NotFound'
import { DeleteButton } from './DeleteButton'
import { PaneForm, type PaneFormProps } from './PaneForm'

type Props<Stored extends { id: number }, Draft, Body> = {
  /** What one of them is called: 'job'. */
  name: string
  items: Stored[]
  /** The address of the form of one of them. */
  addressOf: (id: number) => string
  /** Where the list is, with none of them open. */
  back: string
  /** Where to go from one that was deleted, if it is not back. */
  afterDeleting?: string
  toDraft: (stored: Stored | null) => Draft
  toBody: (draft: Draft) => Body
  /** Store one: a new one if it has no id yet. */
  save: (id: number | null, body: Body) => Promise<Stored>
  remove: (id: number) => Promise<void>
  /** What is lost by deleting one: 'this job and its 2 bullets'; null if it cannot be. */
  whatIsLost: (item: Stored) => string | null
  /** Where the items are read from: it is read again after any change. */
  readFrom: QueryKey
  /** What it is drawn on: next to its list, if nothing else is said. */
  frame?: (form: PaneFormProps<Stored | null, Draft, Body, Stored>) => React.ReactNode
  /** What else changes when one is saved. Deleting it changes nothing but the items. */
  alsoChanges?: QueryKey[]
  /** The fields, given also what is stored, null for a new one. */
  children: (
    draft: Draft,
    change: (fields: Partial<Draft>) => void,
    stored: Stored | null,
  ) => React.ReactNode
}

/** The form of the item in the address, or of a new one, at .../new. */
export function ItemForm<Stored extends { id: number }, Draft, Body>(
  props: Props<Stored, Draft, Body>,
) {
  const { id } = useParams()
  const form = formAt(useLocation())

  const item = id === 'new' ? null : props.items.find((one) => String(one.id) === id)
  if (item === undefined) return <NotFound />
  // The key: another item is another form, with its own draft and errors.
  return <OpenItem key={form} form={form} item={item} {...props} />
}

type OpenProps<Stored extends { id: number }, Draft, Body> = Props<Stored, Draft, Body> & {
  form: string
  item: Stored | null
}

function OpenItem<Stored extends { id: number }, Draft, Body>({
  form,
  item,
  name,
  addressOf,
  back,
  afterDeleting = back,
  save,
  remove,
  whatIsLost,
  readFrom,
  alsoChanges = [],
  frame = (form) => <PaneForm {...form} />,
  children,
  ...drafting
}: OpenProps<Stored, Draft, Body>) {
  const navigate = useNavigate()
  const saving = useSave(
    (body: Body) => save(item?.id ?? null, body),
    [readFrom, ...alsoChanges],
  )
  const deleting = useSave<void, void>(async () => {
    if (item) await remove(item.id)
    // As the same form, so that leaving it does not ask about its changes.
    navigate(afterDeleting, { state: { form } })
  }, [readFrom])
  const lost = item && whatIsLost(item)

  return frame({
    ...drafting,
    title: item ? `Edit ${name}` : `New ${name}`,
    back,
    stored: item,
    saving,
    onSaved: (saved) => {
      // With its own address, saving it again does not add another one.
      if (!item) navigate(addressOf(saved.id), { replace: true, state: { form } })
    },
    actions: lost ? () => <DeleteButton what={lost} deleting={deleting} /> : undefined,
    children: (draft, change) => children(draft, change, item),
  })
}
