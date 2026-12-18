import { useId } from 'react'

import { TextArea } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { type Row, toRow } from '../../facts'
import { type Kind, type Review, sourceId } from '../../resume'
import { below, Notes, notesOf } from './Notes'

/** A bullet of the resume being edited. */
export type BulletRow = Row<{ source_id: string; text: string }>

type Props = {
  title: string
  kind: Kind
  /** Where its bullets are in what is sent, such as 'experiences.0': errors are found by it. */
  name: string
  /** Its bullets in the facts, as the user wrote them. */
  bullets: { id: number; text: string }[]
  /** What the resume prints of it. */
  rows: BulletRow[]
  onChange: (rows: BulletRow[]) => void
  review: Review
  /** What to say of it under its title. */
  about?: React.ReactNode
}

/**
 * A job or a project: each bullet of the resume over its original, and those
 * left out. A bullet removed is left out, and Add puts it back at the end
 * with the user's own text.
 */
export function Entry({ title, kind, name, bullets, rows, onChange, review, about }: Props) {
  const heading = useId()
  const originals = new Map(bullets.map(({ id, text }) => [sourceId(kind, id), text]))
  const chosen = new Set(rows.map(({ source_id }) => source_id))
  const left = bullets.filter(({ id }) => !chosen.has(sourceId(kind, id)))

  return (
    <section aria-labelledby={heading} className="space-y-3">
      <h4 id={heading} className="font-semibold">
        {title}
      </h4>
      {about}
      <Rows item="bullet" rows={rows} onChange={onChange}>
        {(row, index, change) => (
          <TextArea
            label={`Bullet ${index + 1}`}
            name={`${name}.bullets.${index}.text`}
            value={row.text}
            onChange={(text) => change({ text })}
            hint={below(originals.get(row.source_id), notesOf(row.source_id, review))}
          />
        )}
      </Rows>
      {left.length > 0 && (
        <div>
          <p className="text-sm font-medium">Left out</p>
          <ul aria-label="Left out" className="mt-1 space-y-2 text-muted">
            {left.map(({ id, text }) => (
              <li key={id} className="flex items-start gap-2">
                <div className="min-w-0 flex-1">
                  <p>{text}</p>
                  <Notes notes={notesOf(sourceId(kind, id), review, true)} />
                </div>
                <button
                  type="button"
                  onClick={() => onChange([...rows, toRow({ source_id: sourceId(kind, id), text })])}
                  className="rounded border border-muted/50 px-3 py-1 text-sm font-medium text-ink hover:bg-pane"
                >
                  Add
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
