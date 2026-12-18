import type { Issue } from '../../api/client'
import type { Review } from '../../resume'

/** How the screen calls each severity. */
export const TITLES: Record<Issue['severity'], string> = {
  blocking: 'It says what your facts do not',
  warning: 'Worth a look',
}

/** Something said of a field of the resume. */
export type Note = { text: string; danger: boolean }

/**
 * What the validator found in a field, and how it changed since the version before.
 *
 * @param field As the validator names it: 'headline', 'exp:12', 'project:2'...
 * @param left A bullet left out of the resume, and not one in it.
 */
export function notesOf(field: string, review: Review, left = false): Note[] {
  const { changes } = review
  const notes = (review.issues.get(field) ?? []).map((issue) => ({
    text: `${TITLES[issue.severity]}: ${issue.message}`,
    danger: issue.severity === 'blocking',
  }))
  if (changes && left && changes.dropped.has(field)) {
    notes.push({ text: 'In the previous version', danger: false })
  }
  if (changes && !left && changes.added.has(field)) {
    notes.push({ text: 'New since the previous version', danger: false })
  }
  const before = left ? undefined : changes?.before.get(field)
  if (before !== undefined) notes.push({ text: `Before: ${before}`, danger: false })
  return notes
}

/** The notes of a field, a paragraph each: they are said of an item of a list. */
export function Notes({ notes }: { notes: Note[] }) {
  if (notes.length === 0) return null
  return (
    <div className="mt-1 space-y-0.5 text-sm">
      {notes.map(({ text, danger }) => (
        <p key={text} className={danger ? 'text-danger' : 'text-muted'}>
          {text}
        </p>
      ))}
    </div>
  )
}

/** What to say below a text of the resume: the user's own, and its notes. Nothing if neither. */
export function below(original: string | null | undefined, notes: Note[]) {
  if (!original && notes.length === 0) return undefined
  return (
    <>
      {original && (
        <p>
          <span className="font-medium">Original:</span> {original}
        </p>
      )}
      <Notes notes={notes} />
    </>
  )
}
