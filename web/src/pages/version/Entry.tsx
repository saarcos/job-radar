import { useId } from 'react'

import type { Bullet } from '../../api/client'
import { TextArea } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { OUTLINED } from '../../components/office/paper'
import { toRow } from '../../facts'
import { type Kind, type Review, sourceId } from '../../resume'
import type { BulletRow } from './draft'
import { below, Change, Doubts, Marked } from './Notes'

/** A job or a project of the facts. */
export type Owner = {
  id: number
  title: string
  /** What the user did there, for a job. */
  role?: string
  /** Its bullets, as the user wrote them: those added to this version too. */
  bullets: Bullet[]
}

type Props = {
  owner: Owner
  kind: Kind
  /** Where its bullets are in what is sent, such as 'experiences.0': errors are found by it. */
  name: string
  /** What the resume prints of it. */
  rows: BulletRow[]
  onChange: (rows: BulletRow[]) => void
  review: Review
  /** What the resume says as it is stored, by the source_id of each bullet. */
  stored: ReadonlyMap<string, string>
  /** What to say of it under its title. */
  about?: React.ReactNode
  /** What to do with it, next to its title. */
  buttons: React.ReactNode
}

/**
 * A job or a project: each bullet of the resume over its original, and those
 * left out. A bullet removed is left out, and Add puts it back at the end
 * with the user's own text. The user may write new ones, for this version only.
 */
export function Entry({
  owner: { title, role, bullets },
  kind,
  name,
  rows,
  onChange,
  review,
  stored,
  about,
  buttons,
}: Props) {
  const id = useId()
  const originals = new Map(bullets.map((bullet) => [sourceId(kind, bullet.id), bullet]))
  const chosen = new Set(rows.map(({ source_id }) => source_id))
  const left = bullets.filter(({ id }) => !chosen.has(sourceId(kind, id)))

  return (
    <section
      aria-labelledby={role ? `${id}-title ${id}-role` : `${id}-title`}
      className="mt-5 border-t border-[#6d7060] pt-3.5"
    >
      <div className="flex items-center gap-4">
        <div className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-3.5 gap-y-0.5">
          <h4 id={`${id}-title`} className="text-[17px] font-bold">
            {title}
          </h4>
          {role && <p id={`${id}-role`}>{role}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">{buttons}</div>
      </div>
      {about}
      {bullets.length === 0 && rows.length === 0 && (
        <p className="mt-1.5 text-[13px] text-[#3c3f34]">
          Your file has no bullets for this {kind === 'exp' ? 'job' : 'project'}, so the resume
          prints none.
        </p>
      )}
      <div className="mt-4">
        <Rows
          item="bullet"
          rows={rows}
          blank={{ source_id: '', text: '' }}
          onChange={onChange}
          labelled
        >
          {(row, index, change) => {
            const fact = originals.get(row.source_id)
            const added = !fact || fact.added
            const reworded = (stored.get(row.source_id) ?? fact?.text) !== fact?.text
            // One just added has no id yet, and there may be several.
            const field = row.source_id || `new:${row.key}`
            return (
              <Marked field={field} review={review}>
                <TextArea
                  label={`Bullet ${index + 1}`}
                  name={`${name}.bullets.${index}.text`}
                  value={row.text}
                  onChange={(text) => change({ text })}
                  grows={2}
                  hint={below({
                    added,
                    // What the user wrote of one they added is what it says, until a model rewords it.
                    original: added && !reworded ? undefined : fact?.text,
                    field,
                    where: `Line ${index + 1}`,
                    review,
                  })}
                />
              </Marked>
            )
          }}
        </Rows>
      </div>
      {left.length > 0 && (
        <div className="mt-[18px] border-2 border-dashed border-[#6d7060] px-3.5 pt-[11px] pb-[13px]">
          <p className="font-bold">Left out</p>
          <ul aria-label="Left out">
            {left.map(({ id, text, added }) => (
              <LeftOut
                key={id}
                field={sourceId(kind, id)}
                text={text}
                added={added}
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
  /** Whether the user added it to this version, in its language. */
  added: boolean
  review: Review
  onAdd: () => void
}

/** A bullet of the facts that the resume does not print. */
function LeftOut({
  field,
  text,
  added,
  review: { issues, changes, language },
  onAdd,
}: LeftOutProps) {
  // Only what is about its place: the rest was about what the resume said, and
  // this is what the user wrote.
  const misplaced = (issues.get(field) ?? []).filter(({ code }) => code === 'misplaced_bullet')
  return (
    <li className="mt-2 flex items-center gap-4">
      <div className="min-w-0 flex-1">
        <Marked field={field}>
          <p lang={added ? undefined : language}>{text}</p>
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
