import { useLocation, useNavigate, useOutletContext, useParams } from 'react-router'

import {
  deleteItem,
  type Facts,
  type Item,
  type ItemBody,
  saveItem,
  type Section,
} from '../../api/client'
import { useSaveFacts } from '../../api/queries'
import { DeleteButton } from '../../components/form/DeleteButton'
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

function Delete({ section, name, item, form }: DeleteProps) {
  const navigate = useNavigate()
  const deleting = useSaveFacts<void, void>(async () => {
    await deleteItem(section, item.id)
    // As the same form, so that leaving it does not ask about its changes.
    navigate('/resume', { state: { form } })
  })
  return <DeleteButton what={whatIsLost(name, item)} deleting={deleting} />
}

function whatIsLost(name: string, item: Item<Section>): string {
  const bullets = 'bullets' in item ? item.bullets.length : 0
  if (bullets === 0) return `this ${name}`
  return `this ${name} and its ${bullets === 1 ? 'bullet' : `${bullets} bullets`}`
}
