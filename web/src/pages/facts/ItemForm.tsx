import { useId, useState } from 'react'
import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router'

import {
  deleteItem,
  type Facts,
  type Item,
  type ItemBody,
  messageOf,
  saveItem,
  type Section,
} from '../../api/client'
import { useSaveFacts } from '../../api/queries'
import { FactForm, type Fields } from '../../components/form/FactForm'
import { formAt } from '../../facts'
import { NotFound } from '../Facts'

type Props<S extends Section, Draft> = {
  section: S
  /** What one of them is called: 'job'. */
  name: string
  toDraft: (item: Item<S> | null) => Draft
  toBody: (draft: Draft) => ItemBody<S>
  children: Fields<Draft>
}

/** The form of the item in the address, or of a new one. */
export function ItemForm<S extends Section, Draft>({
  section,
  name,
  toDraft,
  toBody,
  children,
}: Props<S, Draft>) {
  const items: Item<S>[] = useOutletContext<Facts>()[section]
  const { id } = useParams()
  const navigate = useNavigate()
  const form = formAt(useLocation())

  const item = id === 'new' ? null : items.find((one) => String(one.id) === id)
  if (item === undefined) return <NotFound />
  return (
    <FactForm
      key={form}
      title={item ? `Edit ${name}` : `New ${name}`}
      stored={item}
      toDraft={toDraft}
      toBody={toBody}
      save={(body) => saveItem(section, item?.id ?? null, body)}
      onSaved={(saved) => {
        // With its own address, saving it again does not add another one.
        if (!item) navigate(`/resume/${section}/${saved.id}`, { replace: true, state: { form } })
      }}
      action={item && <Delete section={section} name={name} item={item} form={form} />}
    >
      {children}
    </FactForm>
  )
}

type DeleteProps = { section: Section; name: string; item: Item<Section>; form: string }

/** Deleting cannot be undone, so it asks first. */
function Delete({ section, name, item, form }: DeleteProps) {
  const [asking, setAsking] = useState(false)
  const navigate = useNavigate()
  const question = useId()
  const { mutate, isPending, error } = useSaveFacts(async () => {
    await deleteItem(section, item.id)
    // As the same form, so that leaving it does not ask about its changes.
    navigate('/resume', { state: { form } })
  })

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
      <p id={question}>Delete {whatIsLost(name, item)}? It cannot be undone.</p>
      <div className="mt-2 flex justify-end gap-3">
        <button
          type="button"
          disabled={isPending}
          onClick={() => mutate(undefined)}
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

function whatIsLost(name: string, item: Item<Section>): string {
  const bullets = 'bullets' in item ? item.bullets.length : 0
  if (bullets === 0) return `this ${name}`
  return `this ${name} and its ${bullets === 1 ? 'bullet' : `${bullets} bullets`}`
}
