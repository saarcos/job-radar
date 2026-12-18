import { useId } from 'react'

import type {
  AdaptedEntry,
  Content,
  ContentIn,
  Issue,
  ResumeVersionDetail,
  Validation,
} from '../../api/client'
import { useEditVersion } from '../../api/queries'
import { DraftForm } from '../../components/form/DraftForm'
import { TextArea, TextField } from '../../components/form/Field'
import { toRow } from '../../facts'
import { day } from '../../format'
import { changes, fieldsShown, place, placeIssues, type Review, sameFacts } from '../../resume'
import { type BulletRow, Entry } from './Entry'
import { below, Notes, notesOf, TITLES } from './Notes'

type DraftEntry = { id: number; bullets: BulletRow[] }
type Draft = Omit<Content, 'experiences' | 'projects'> & {
  experiences: DraftEntry[]
  projects: DraftEntry[]
}

const toEntry = ({ id, bullets }: AdaptedEntry): DraftEntry => ({ id, bullets: bullets.map(toRow) })

const toDraft = ({ content }: ResumeVersionDetail): Draft => ({
  ...content,
  experiences: content.experiences.map(toEntry),
  projects: content.projects.map(toEntry),
})

// Field by field: the API refuses one more.
const toBody = (draft: Draft): ContentIn => {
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

type Props = {
  version: ResumeVersionDetail
  /** The version before in the same language, once it is read. */
  previous: ResumeVersionDetail | undefined
  /** What else there is to do with it, next to Save: some of it waits for the changes to be saved. */
  actions: (unsaved: boolean) => React.ReactNode
}

/**
 * What a resume prints, part by part, next to the facts it came from, to
 * edit by hand. It stays the same version: no model is asked. One that was sent
 * is only read.
 *
 * What it is compared with is what is stored, and not the draft: Before is
 * always what the version before said.
 */
export function ContentForm({ version, previous, actions }: Props) {
  const saving = useEditVersion(version.id)
  const { facts, content, validation } = version
  const { at, elsewhere } = placeIssues(validation?.issues ?? [], fieldsShown(facts, content))
  const comparable = previous !== undefined && sameFacts(previous.facts, facts)
  const review: Review = {
    issues: at,
    changes: comparable ? changes(previous.content, content) : null,
  }
  const jobs = new Map(facts.experiences.map((job) => [job.id, job]))
  const projects = new Map(facts.projects.map((project) => [project.id, project]))
  const original = facts.profile

  return (
    <DraftForm
      stored={version}
      toDraft={toDraft}
      toBody={toBody}
      saving={saving}
      actions={actions}
      locked={version.sent}
      className="space-y-8"
    >
      {(draft, change) => (
        <>
          <Checks validation={validation} elsewhere={elsewhere} />
          {previous && <Comparison previous={previous} review={review} />}
          <TextField
            label="Headline"
            name="headline"
            value={draft.headline}
            onChange={(headline) => change({ headline })}
            hint={below(original?.headline, notesOf('headline', review))}
          />
          <TextArea
            label="Summary"
            name="summary"
            optional
            value={draft.summary}
            onChange={(summary) => change({ summary })}
            hint={below(original?.summary, notesOf('summary', review))}
          />
          {/* printed() gives every job an entry, in the order of the facts. */}
          <Part title="Experience">
            {draft.experiences.map((entry, index) => {
              const job = jobs.get(entry.id)
              return (
                job && (
                  <Entry
                    key={entry.id}
                    title={`${job.company} · ${job.role}`}
                    kind="exp"
                    name={`experiences.${index}`}
                    bullets={job.bullets}
                    rows={entry.bullets}
                    onChange={(bullets) =>
                      change({ experiences: draft.experiences.with(index, { ...entry, bullets }) })
                    }
                    review={review}
                  />
                )
              )
            })}
          </Part>
          {draft.projects.length > 0 && (
            <Part title="Projects">
              {draft.projects.map((entry, index) => {
                const project = projects.get(entry.id)
                return (
                  project && (
                    <Entry
                      key={entry.id}
                      title={project.name}
                      kind="proj"
                      name={`projects.${index}`}
                      bullets={project.bullets}
                      rows={entry.bullets}
                      onChange={(bullets) =>
                        change({ projects: draft.projects.with(index, { ...entry, bullets }) })
                      }
                      review={review}
                      about={<Notes notes={notesOf(`project:${entry.id}`, review)} />}
                    />
                  )
                )
              })}
            </Part>
          )}
          {draft.translations.length > 0 && (
            <Part title="Translations">
              {draft.translations.map(({ original, translation }, index) => (
                <TextField
                  key={original}
                  label={original}
                  name={`translations.${index}.translation`}
                  value={translation}
                  onChange={(text) =>
                    change({
                      translations: draft.translations.with(index, {
                        original,
                        translation: text,
                      }),
                    })
                  }
                  hint={below(null, notesOf(`translation:${original}`, review))}
                />
              ))}
            </Part>
          )}
        </>
      )}
    </DraftForm>
  )
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className="space-y-5">
      <h3 id={heading} className="text-lg font-semibold">
        {title}
      </h3>
      {children}
    </section>
  )
}

/** Which version this one is compared with, and the projects it no longer has. */
function Comparison({ previous, review }: { previous: ResumeVersionDetail; review: Review }) {
  const when = day(previous.created_at)
  if (!review.changes) {
    return (
      <p className="text-sm text-muted">{`Not compared with the version of ${when}: your facts changed since.`}</p>
    )
  }
  const names = new Map(previous.facts.projects.map(({ id, name }) => [id, name]))
  const gone = review.changes.droppedProjects.map((id) => names.get(id) ?? `Project ${id}`)
  return (
    <div className="text-sm text-muted">
      <p>{`Compared with the version of ${when}.`}</p>
      {gone.length > 0 && <p>{`No longer in it: ${gone.join(', ')}.`}</p>}
    </div>
  )
}

/**
 * What the validator found, as a whole, and the issues with no place below.
 * It never stops the download: the user signs the resume.
 */
function Checks({ validation, elsewhere }: { validation: Validation | null; elsewhere: Issue[] }) {
  if (!validation) {
    return (
      <p className="text-sm text-muted">
        Not checked: it was written before resumes were checked. Read it before sending it.
      </p>
    )
  }
  const count = validation.issues.length
  const blocking = elsewhere.filter((issue) => issue.severity === 'blocking')
  const warnings = elsewhere.filter((issue) => issue.severity === 'warning')
  return (
    <div className="space-y-3 text-sm">
      <p>
        {count === 0
          ? 'The validator found nothing: every number and named technology is in your facts.'
          : `The validator found ${count} ${count === 1 ? 'issue' : 'issues'}, each next to what it is about.`}
      </p>
      <Issues title={TITLES.blocking} issues={blocking} className="text-danger" />
      <Issues title={TITLES.warning} issues={warnings} />
      <p className="text-muted">Nothing else is checked: read it before sending it.</p>
    </div>
  )
}

type IssuesProps = { title: string; issues: Issue[]; className?: string }

function Issues({ title, issues, className = '' }: IssuesProps) {
  const id = useId()
  if (issues.length === 0) return null
  return (
    <div className={className}>
      <p id={id} className="font-semibold">
        {title}
      </p>
      <ul aria-labelledby={id} className="mt-1 list-disc pl-5">
        {/* By position: the list never changes, and two issues may be alike. */}
        {issues.map((issue, index) => (
          <li key={index}>
            <span className="font-medium">{place(issue.field)}</span>: {issue.message}
          </li>
        ))}
      </ul>
    </div>
  )
}
