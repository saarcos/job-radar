import type { Issue } from '../../api/client'
import type { Review } from '../../resume'

/** How the screen calls each severity. */
export const TITLES: Record<Issue['severity'], string> = {
  blocking: 'It says what your facts do not',
  warning: 'Worth a look',
}

type Props = {
  /** As the validator names it: 'headline', 'exp:12', 'project:2'... */
  field: string
  review: Review
  /** A bullet left out of the resume, and not one in it. */
  left?: boolean
}

/** What the validator found in a field, and how it changed since the version before. */
export function Notes({ field, review, left = false }: Props) {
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

  if (notes.length === 0) return null
  // Paragraphs and not a list: they are said of an item of a list.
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
