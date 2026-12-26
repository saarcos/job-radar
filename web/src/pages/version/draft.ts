import type { AdaptedEntry, Content, ContentIn, ResumeVersionDetail } from '../../api/client'
import { type Row, toRow } from '../../facts'
import { type Kind, sourceId } from '../../resume'

/** A bullet of the resume being edited. One the user has just added has no source_id: ''. */
export type BulletRow = Row<{ source_id: string; text: string }>

export type DraftEntry = { id: number; bullets: BulletRow[] }

/** A resume being edited by hand. */
export type Draft = Omit<Content, 'experiences' | 'projects'> & {
  experiences: DraftEntry[]
  projects: DraftEntry[]
  /** What was left out since the last save, as it was: put back, it says the same. */
  left: { experiences: DraftEntry[]; projects: DraftEntry[] }
}

const toEntry = ({ id, bullets }: AdaptedEntry): DraftEntry => ({ id, bullets: bullets.map(toRow) })

export const toDraft = ({ content }: ResumeVersionDetail): Draft => ({
  ...content,
  experiences: content.experiences.map(toEntry),
  projects: content.projects.map(toEntry),
  left: { experiences: [], projects: [] },
})

/** A job or a project with all its bullets, as the user wrote them. */
export const entryOf = (
  kind: Kind,
  { id, bullets }: { id: number; bullets: { id: number; text: string }[] },
): DraftEntry => ({
  id,
  bullets: bullets.map((bullet) => toRow({ source_id: sourceId(kind, bullet.id), text: bullet.text })),
})

/**
 * What was written while a draft was being saved, with the ids that the API
 * gave to the bullets added in it: without them, the next save would add them
 * again.
 */
export function withIds(now: Draft, sent: Draft, saved: Draft): Draft {
  const ids = new Map<number, string>()
  for (const part of ['experiences', 'projects'] as const) {
    const stored = new Map(saved[part].map(({ id, bullets }) => [id, bullets]))
    for (const { id, bullets } of sent[part]) {
      bullets.forEach(({ key }, index) => {
        const source = stored.get(id)?.[index]?.source_id
        if (source !== undefined) ids.set(key, source)
      })
    }
  }
  const entry = ({ id, bullets }: DraftEntry): DraftEntry => ({
    id,
    bullets: bullets.map((row) => ({ ...row, source_id: row.source_id || (ids.get(row.key) ?? '') })),
  })
  // What was left out in what was sent is now saved without it.
  const left = (part: 'experiences' | 'projects') => {
    const gone = new Set(sent.left[part].map(({ id }) => id))
    return now.left[part].filter(({ id }) => !gone.has(id)).map(entry)
  }
  return {
    ...now,
    experiences: now.experiences.map(entry),
    projects: now.projects.map(entry),
    left: { experiences: left('experiences'), projects: left('projects') },
  }
}

/**
 * What is sent to be saved. Field by field: the API refuses one more.
 *
 * @param last What was saved last. If why the user wants the job is the same in
 *   it, it is left as the API has it: a model may have written another since.
 */
export const toBody = (draft: Draft, last?: Draft): ContentIn => {
  const entry = ({ id, bullets }: DraftEntry) => ({
    id,
    bullets: bullets.map(({ source_id, text }) => ({ source_id, text })),
  })
  return {
    headline: draft.headline,
    summary: draft.summary,
    experiences: draft.experiences.map(entry),
    projects: draft.projects.map(entry),
    skills_highlighted: draft.skills_highlighted,
    translations: draft.translations.map(({ original, translation }) => ({
      original,
      translation,
    })),
    interest: draft.interest === last?.interest ? null : draft.interest,
  }
}
