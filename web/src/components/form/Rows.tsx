import { moved, type Row, toRow } from '../../facts'

type Props<T> = {
  /** What one of them is called: 'link'. */
  item: string
  rows: Row<T>[]
  onChange: (rows: Row<T>[]) => void
  /** What a new one starts with. */
  blank: T
  children: (row: Row<T>, index: number, change: (fields: Partial<T>) => void) => React.ReactNode
}

/** A list edited inside a form: its rows are added, removed and moved. */
export function Rows<T>({ item, rows, onChange, blank, children }: Props<T>) {
  return (
    <div>
      <ol className="space-y-3">
        {rows.map((row, index) => (
          <li key={row.key} className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              {children(row, index, (fields) =>
                onChange(rows.with(index, { ...row, ...fields })),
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
          </li>
        ))}
      </ol>
      <button
        type="button"
        onClick={() => onChange([...rows, toRow(blank)])}
        className="mt-3 rounded border border-muted/50 px-3 py-1.5 text-sm font-medium hover:bg-pane"
      >
        Add a {item}
      </button>
    </div>
  )
}

/** Arrows to move something one place up or down its list. */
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
    { symbol: '↑', direction: 'up', to: index - 1 },
    { symbol: '↓', direction: 'down', to: index + 1 },
  ]
  return (
    <div className="flex shrink-0">
      {arrows.map(({ symbol, direction, to }) => (
        <button
          key={direction}
          type="button"
          aria-label={`Move ${name} ${direction}`}
          disabled={to < 0 || to >= count}
          onClick={() => onMove(to)}
          className="rounded px-2 py-1 text-muted enabled:hover:bg-hover enabled:hover:text-ink disabled:opacity-30"
        >
          {symbol}
        </button>
      ))}
    </div>
  )
}
