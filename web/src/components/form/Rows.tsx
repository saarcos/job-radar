import { useEffect, useRef, useState } from 'react'

import { moved, type Row, toRow } from '../../facts'

/** Where in its text to go on writing. */
type Caret = 'start' | 'end'

type Props<T> = {
  /** What one of them is called: 'link'. */
  item: string
  rows: Row<T>[]
  onChange: (rows: Row<T>[]) => void
  /** What a new one starts with; without it, nothing is added here. */
  blank?: T
  children: (
    row: Row<T>,
    index: number,
    change: (fields: Partial<T>) => void,
    /** Put these in its place: the first one keeps the row, and the last one gets the caret. */
    replace: (values: [T, ...T[]], caret: Caret) => void,
  ) => React.ReactNode
}

/** A list edited inside a form: its rows are added, removed and moved. */
export function Rows<T>({ item, rows, onChange, blank, children }: Props<T>) {
  /** The last row added, to go on writing in it. */
  const [added, setAdded] = useState<{ key: number | undefined; caret: Caret }>()

  /** Change some rows for others, and focus the last one. */
  function put(at: number, count: number, others: Row<T>[], caret: Caret) {
    setAdded({ key: others.at(-1)?.key, caret })
    onChange(rows.toSpliced(at, count, ...others))
  }

  return (
    <div>
      <ol className="space-y-3">
        {rows.map((row, index) => (
          <Item key={row.key} caret={row.key === added?.key ? added.caret : undefined}>
            <div className="min-w-0 flex-1">
              {children(
                row,
                index,
                (fields) => onChange(rows.with(index, { ...row, ...fields })),
                ([first, ...rest], caret) => {
                  const others = [{ ...first, key: row.key }, ...rest.map((value) => toRow(value))]
                  put(index, 1, others, caret)
                },
              )}
            </div>
            <MoveButtons
              name={`${item} ${index + 1}`}
              index={index}
              count={rows.length}
              onMove={(to) => onChange(moved(rows, index, to))}
            />
            <button
              type="button"
              aria-label={`Remove ${item} ${index + 1}`}
              onClick={() => onChange(rows.toSpliced(index, 1))}
              className="rounded px-2 py-1 text-muted hover:bg-hover hover:text-danger"
            >
              ×
            </button>
          </Item>
        ))}
      </ol>
      {blank !== undefined && (
        <button
          type="button"
          onClick={() => put(rows.length, 0, [toRow(blank)], 'start')}
          className="mt-3 rounded border border-muted/50 px-3 py-1.5 text-sm font-medium hover:bg-pane"
        >
          Add a {item}
        </button>
      )}
    </div>
  )
}

/** A row; with a caret, its first field is focused. */
function Item({ caret, children }: { caret: Caret | undefined; children: React.ReactNode }) {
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
    <li ref={row} className="flex items-start gap-2">
      {children}
    </li>
  )
}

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
}: {
  name: string
  index: number
  count: number
  onMove: (to: number) => void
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
          className="rounded px-2 py-1 text-muted not-aria-disabled:hover:bg-hover not-aria-disabled:hover:text-ink aria-disabled:opacity-30"
        >
          {symbol}
        </button>
      ))}
    </div>
  )
}
