import { useEffect, useRef, useState } from 'react'

import { moved, type Row, toRow } from '../../facts'

/** Where in its text to go on writing. */
export type Caret = 'start' | 'end'

type Props<T> = {
  /** What one of them is called: 'link'. */
  item: string
  rows: Row<T>[]
  onChange: (rows: Row<T>[]) => void
  /** What a new one starts with; without it, nothing is added here. */
  blank?: T
  /** Its fields have their labels above: its buttons go next to the fields. */
  labelled?: boolean
  children: (
    row: Row<T>,
    index: number,
    change: (fields: Partial<T>) => void,
    /** Put these in its place: the first one keeps the row, and the last one gets the caret. */
    replace: (values: [T, ...T[]], caret: Caret) => void,
  ) => React.ReactNode
}

/**
 * What a list edited inside a form does to its rows, wherever they are laid
 * out: the row added last is where the user goes on writing.
 */
export function useRows<T>(rows: Row<T>[], onChange: (rows: Row<T>[]) => void) {
  /** The last row added, to go on writing in it. */
  const [added, setAdded] = useState<{ key: number | undefined; caret: Caret }>()

  /** Change some rows for others, and focus the last one. */
  function put(at: number, count: number, others: Row<T>[], caret: Caret) {
    setAdded({ key: others.at(-1)?.key, caret })
    onChange(rows.toSpliced(at, count, ...others))
  }

  return {
    /** Where to go on writing in a row: only in the one added last. */
    caretOf: (row: Row<T>) => (row.key === added?.key ? added.caret : undefined),
    change: (index: number, fields: Partial<T>) =>
      onChange(rows.map((row, at) => (at === index ? { ...row, ...fields } : row))),
    replace: (index: number, [first, ...rest]: [T, ...T[]], caret: Caret) => {
      const others = [{ ...first, key: rows[index]!.key }, ...rest.map((value) => toRow(value))]
      put(index, 1, others, caret)
    },
    move: (index: number, to: number) => onChange(moved(rows, index, to)),
    remove: (index: number) => onChange(rows.toSpliced(index, 1)),
    add: (blank: T) => put(rows.length, 0, [toRow(blank)], 'start'),
  }
}

/** A list edited inside a form: its rows are added, removed and moved. */
export function Rows<T>({
  item,
  rows,
  onChange,
  blank,
  labelled = false,
  children,
}: Props<T>) {
  const list = useRows(rows, onChange)
  return (
    <div>
      <ol className="space-y-3">
        {rows.map((row, index) => (
          <RowItem key={row.key} caret={list.caretOf(row)} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              {children(
                row,
                index,
                (fields) => list.change(index, fields),
                (values, caret) => list.replace(index, values, caret),
              )}
            </div>
            {/* In a form that is only read there is nothing to do with it, nor room to keep. */}
            <div className={`flex gap-2 in-[fieldset:disabled]:hidden ${labelled ? 'office:mt-[1lh]' : ''}`}>
              <MoveButtons
                name={`${item} ${index + 1}`}
                index={index}
                count={rows.length}
                onMove={(to) => list.move(index, to)}
              />
              <RemoveButton name={`${item} ${index + 1}`} onRemove={() => list.remove(index)} />
            </div>
          </RowItem>
        ))}
      </ol>
      {blank !== undefined && <AddButton item={item} onAdd={() => list.add(blank)} />}
    </div>
  )
}

/** A row; with a caret, its first field is focused. */
export function RowItem({
  caret,
  className,
  children,
  ...item
}: { caret: Caret | undefined } & React.ComponentProps<'li'>) {
  const row = useRef<HTMLLIElement>(null)
  useEffect(() => {
    const field = row.current?.querySelector<HTMLInputElement | HTMLTextAreaElement>(
      'input, textarea',
    )
    if (!caret || !field) return
    field.focus()
    const at = caret === 'start' ? 0 : field.value.length
    field.setSelectionRange(at, at)
  }, [caret])
  return (
    <li ref={row} className={className} {...item}>
      {children}
    </li>
  )
}

// On the paper of the relay, as the keys of a typewriter: square, and drawn.
const SMALL =
  'office:mt-1 office:h-[38px] office:w-[30px] office:border office:border-sheet-ink office:p-0 office:font-bold office:text-sheet-ink'

const ARROW = `rounded px-2 py-1 text-muted not-aria-disabled:hover:bg-hover not-aria-disabled:hover:text-ink aria-disabled:opacity-30 ${SMALL} office:aria-disabled:border-dashed office:aria-disabled:border-[#6d7060] office:aria-disabled:text-[#3f4237] office:aria-disabled:opacity-100`

/**
 * Arrows to move something one place up or down its list.
 *
 * At the end of it, one of them does nothing. It is not disabled, because it
 * would lose the focus: whoever moves with the keyboard would lose their place.
 */
export function MoveButtons({
  name,
  index,
  count,
  onMove,
  look = ARROW,
}: {
  name: string
  index: number
  count: number
  onMove: (to: number) => void
  /** How each arrow is drawn: small, if nothing else is said. */
  look?: string
}) {
  const arrows = [
    { symbol: '↑', direction: 'up', to: index - 1, atTheEnd: index === 0 },
    { symbol: '↓', direction: 'down', to: index + 1, atTheEnd: index === count - 1 },
  ]
  return (
    <div className="flex shrink-0">
      {arrows.map(({ symbol, direction, to, atTheEnd }) => (
        <button
          key={direction}
          type="button"
          aria-label={`Move ${name} ${direction}`}
          aria-disabled={atTheEnd}
          onClick={() => atTheEnd || onMove(to)}
          className={look}
        >
          {symbol}
        </button>
      ))}
    </div>
  )
}

export const RemoveButton = ({ name, onRemove }: { name: string; onRemove: () => void }) => (
  <button
    type="button"
    aria-label={`Remove ${name}`}
    onClick={onRemove}
    className={`rounded px-2 py-1 text-muted hover:bg-hover hover:text-danger ${SMALL}`}
  >
    ×
  </button>
)

export const AddButton = ({ item, onAdd }: { item: string; onAdd: () => void }) => (
  <button
    type="button"
    onClick={onAdd}
    className="mt-3 rounded border border-muted/50 px-3 py-1.5 text-sm font-medium hover:bg-pane office:min-h-[34px] office:border-2 office:border-sheet-ink office:px-3 office:pt-0 office:pb-px office:text-sm office:font-bold office:text-sheet-ink"
  >
    Add a {item}
  </button>
)
