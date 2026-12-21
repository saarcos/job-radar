import { useOutletContext } from 'react-router'

import { ADVICE } from '../../advice'
import {
  deleteItem,
  type Facts,
  type Item,
  type ItemBody,
  saveItem,
  type Section,
} from '../../api/client'
import { FACTS } from '../../api/queries'
import type { Fields } from '../../components/form/DraftForm'
import { ItemForm as AnyItemForm } from '../../components/form/ItemForm'
import { SheetForm } from '../../components/office/SheetForm'

type Props<S extends Section, Draft> = {
  section: S
  /** What one of them is called: 'job'. */
  name: string
  toDraft: (item: Item<S> | null) => Draft
  toBody: (draft: Draft) => ItemBody<S>
  children: Fields<Draft>
}

/** The form of an item of a list of the resume. */
export function ItemForm<S extends Section, Draft>({ section, ...form }: Props<S, Draft>) {
  const items: Item<S>[] = useOutletContext<Facts>()[section]
  return (
    <AnyItemForm
      {...form}
      items={items}
      addressOf={(id) => `/resume/${section}/${id}`}
      back="/resume"
      save={(id, body) => saveItem(section, id, body)}
      remove={(id) => deleteItem(section, id)}
      whatIsLost={(item) => whatIsLost(form.name, item)}
      readFrom={FACTS}
      frame={(form) => <SheetForm {...form} says={ADVICE[section]} />}
    />
  )
}

function whatIsLost(name: string, item: Item<Section>): string {
  const bullets = 'bullets' in item ? item.bullets.length : 0
  if (bullets === 0) return `this ${name}`
  return `this ${name} and its ${bullets === 1 ? 'bullet' : `${bullets} bullets`}`
}
