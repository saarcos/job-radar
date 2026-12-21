import type { AdaptedEntry, Content, ContentIn, ResumeVersionDetail } from '../../api/client'
import { type Row, toRow } from '../../facts'

/** A bullet of the resume being edited. */
export type BulletRow = Row<{ source_id: string; text: string }>

export type DraftEntry = { id: number; bullets: BulletRow[] }

/** A resume being edited by hand. */
export type Draft = Omit<Content, 'experiences' | 'projects'> & {
  experiences: DraftEntry[]
  projects: DraftEntry[]
}

const toEntry = ({ id, bullets }: AdaptedEntry): DraftEntry => ({ id, bullets: bullets.map(toRow) })

export const toDraft = ({ content }: ResumeVersionDetail): Draft => ({
  ...content,
  experiences: content.experiences.map(toEntry),
  projects: content.projects.map(toEntry),
})

// Field by field: the API refuses one more.
export const toBody = (draft: Draft): ContentIn => {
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
  }
}
