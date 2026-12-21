import { useId } from 'react'

import { TextArea } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { OUTLINED } from '../../components/office/paper'
import { toRow } from '../../facts'
import { type Kind, type Review, sourceId } from '../../resume'
import type { BulletRow } from './draft'
import { below, Change, Doubts, Marked } from './Notes'

type Props = {
  title: string
  /** What the user did there, for a job. */
  role?: string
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
export function Entry({ title, role, kind, name, bullets, rows, onChange, review, about }: Props) {
  const id = useId()
  const originals = new Map(bullets.map(({ id, text }) => [sourceId(kind, id), text]))
  const chosen = new Set(rows.map(({ source_id }) => source_id))
  const left = bullets.filter(({ id }) => !chosen.has(sourceId(kind, id)))

  return (
    <section
      aria-labelledby={role ? `${id}-title ${id}-role` : `${id}-title`}
      className="mt-5 border-t border-[#6d7060] pt-3.5"
    >
      <div className="flex flex-wrap items-baseline gap-x-3.5 gap-y-0.5">
        <h4 id={`${id}-title`} className="text-[17px] font-bold">
          {title}
        </h4>
        {role && <p id={`${id}-role`}>{role}</p>}
      </div>
      {about}
      {bullets.length === 0 && (
        <p className="mt-1.5 text-[13px] text-[#3c3f34]">
          Your file has no bullets for this {kind === 'exp' ? 'job' : 'project'}, so the resume
          prints none.
        </p>
      )}
      {rows.length > 0 && (
        <div className="mt-4">
          <Rows item="bullet" rows={rows} onChange={onChange} labelled>
            {(row, index, change) => (
              <Marked field={row.source_id} review={review}>
                <TextArea
                  label={`Bullet ${index + 1}`}
                  name={`${name}.bullets.${index}.text`}
                  value={row.text}
                  onChange={(text) => change({ text })}
                  grows={2}
                  hint={below({
                    original: originals.get(row.source_id),
                    field: row.source_id,
                    where: `Line ${index + 1}`,
                    review,
                  })}
                />
              </Marked>
            )}
          </Rows>
        </div>
      )}
      {left.length > 0 && (
        <div className="mt-[18px] border-2 border-dashed border-[#6d7060] px-3.5 pt-[11px] pb-[13px]">
          <p className="font-bold">Left out</p>
          <ul aria-label="Left out">
            {left.map(({ id, text }) => (
              <LeftOut
                key={id}
                field={sourceId(kind, id)}
                text={text}
                review={review}
                onAdd={() => onChange([...rows, toRow({ source_id: sourceId(kind, id), text })])}
              />
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

type LeftOutProps = {
  /** The bullet, as the validator names it. */
  field: string
  text: string
  review: Review
  onAdd: () => void
}

/** A bullet of the facts that the resume does not print. */
function LeftOut({ field, text, review: { issues, changes, language }, onAdd }: LeftOutProps) {
  // Only what is about its place: the rest was about what the resume said, and
  // this is what the user wrote.
  const misplaced = (issues.get(field) ?? []).filter(({ code }) => code === 'misplaced_bullet')
  return (
    <li className="mt-2 flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <Marked field={field}>
          <p lang={language}>{text}</p>
          {misplaced.length > 0 && <Doubts field={field} warnings={misplaced} />}
          {changes?.dropped.has(field) && <Change>In the previous version</Change>}
        </Marked>
      </div>
      <button
        type="button"
        aria-label={`Add: ${text}`}
        onClick={onAdd}
        className={`${OUTLINED} min-h-[34px] px-3 pb-px`}
      >
        Add
      </button>
    </li>
  )
}
