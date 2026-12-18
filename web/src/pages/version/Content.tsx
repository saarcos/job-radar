import { useId } from 'react'

import type { Issue, ResumeVersionDetail, Validation } from '../../api/client'
import { day } from '../../format'
import { changes, fieldsShown, place, placeIssues, type Review, sameFacts } from '../../resume'
import { Entry } from './Entry'
import { Notes, TITLES } from './Notes'

type Props = {
  version: ResumeVersionDetail
  /** The version before in the same language, once it is read. */
  previous: ResumeVersionDetail | undefined
}

/** What a resume prints, part by part, next to the facts it came from. */
export function Content({ version, previous }: Props) {
  const { facts, content, validation } = version
  const { at, elsewhere } = placeIssues(validation?.issues ?? [], fieldsShown(facts, content))
  const comparable = previous !== undefined && sameFacts(previous.facts, facts)
  const review: Review = {
    issues: at,
    changes: comparable ? changes(previous.content, content) : null,
  }
  // printed() gives every job an entry, in the order of the facts.
  const entries = new Map(content.experiences.map((entry) => [entry.id, entry]))
  const projects = new Map(facts.projects.map((project) => [project.id, project]))
  const original = facts.profile

  return (
    <div className="space-y-8">
      <Checks validation={validation} elsewhere={elsewhere} />
      {previous && <Comparison previous={previous} review={review} />}
      <Text
        title="Headline"
        field="headline"
        original={original?.headline ?? ''}
        text={content.headline}
        review={review}
      />
      {(content.summary || original?.summary) && (
        <Text
          title="Summary"
          field="summary"
          original={original?.summary || 'None'}
          text={content.summary || 'None'}
          review={review}
        />
      )}
      <Part title="Experience">
        {facts.experiences.map((job) => (
          <Entry
            key={job.id}
            title={`${job.company} · ${job.role}`}
            kind="exp"
            bullets={job.bullets}
            entry={entries.get(job.id) ?? { id: job.id, bullets: [] }}
            review={review}
          />
        ))}
      </Part>
      {content.projects.length > 0 && (
        <Part title="Projects">
          {content.projects.map((entry) => {
            const project = projects.get(entry.id)
            return (
              project && (
                <Entry
                  key={entry.id}
                  title={project.name}
                  kind="proj"
                  bullets={project.bullets}
                  entry={entry}
                  review={review}
                  about={<Notes field={`project:${entry.id}`} review={review} />}
                />
              )
            )
          })}
        </Part>
      )}
      {content.translations.length > 0 && (
        <Part title="Translations">
          <dl className="space-y-2">
            {content.translations.map(({ original, translation }) => (
              <div key={original}>
                <dt className="text-sm text-muted">{original}</dt>
                <dd>
                  {translation}
                  <Notes field={`translation:${original}`} review={review} />
                </dd>
              </div>
            ))}
          </dl>
        </Part>
      )}
    </div>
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

type TextProps = { title: string; field: string; original: string; text: string; review: Review }

/** The headline or the summary, under the user's own. */
function Text({ title, field, original, text, review }: TextProps) {
  const heading = useId()
  return (
    <section aria-labelledby={heading}>
      <h3 id={heading} className="text-lg font-semibold">
        {title}
      </h3>
      <p className="text-sm text-muted">
        <span className="font-medium">Original:</span> {original}
      </p>
      <p>{text}</p>
      <Notes field={field} review={review} />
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
