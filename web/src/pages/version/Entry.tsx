import { useId } from 'react'

import type { AdaptedEntry } from '../../api/client'
import { type Kind, type Review, sourceId } from '../../resume'
import { Notes } from './Notes'

type Props = {
  title: string
  kind: Kind
  /** Its bullets in the facts, as the user wrote them. */
  bullets: { id: number; text: string }[]
  /** What the resume prints of it. */
  entry: AdaptedEntry
  review: Review
  /** What to say of it under its title. */
  about?: React.ReactNode
}

/** A job or a project: each bullet of the resume under its original, and those left out. */
export function Entry({ title, kind, bullets, entry, review, about }: Props) {
  const heading = useId()
  const originals = new Map(bullets.map(({ id, text }) => [sourceId(kind, id), text]))
  const chosen = new Set(entry.bullets.map(({ source_id }) => source_id))
  const left = bullets.filter(({ id }) => !chosen.has(sourceId(kind, id)))

  return (
    <section aria-labelledby={heading} className="space-y-3">
      <h4 id={heading} className="font-semibold">
        {title}
      </h4>
      {about}
      {entry.bullets.length > 0 && (
        <ol aria-label="In the resume" className="space-y-3">
          {entry.bullets.map(({ source_id, text }) => (
            <li key={source_id}>
              <p className="text-sm text-muted">
                <span className="font-medium">Original:</span> {originals.get(source_id)}
              </p>
              <p>{text}</p>
              <Notes field={source_id} review={review} />
            </li>
          ))}
        </ol>
      )}
      {left.length > 0 && (
        <div>
          <p className="text-sm font-medium">Left out</p>
          <ul aria-label="Left out" className="mt-1 space-y-2 text-muted">
            {left.map(({ id, text }) => (
              <li key={id}>
                {text}
                <Notes field={sourceId(kind, id)} review={review} left />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}
