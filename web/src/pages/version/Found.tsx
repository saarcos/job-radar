import { useId } from 'react'

import type { Issue, ResumeVersionDetail } from '../../api/client'
import { day } from '../../format'
import { type Chosen, place, type Review } from '../../resume'
import { TITLES, ToField } from './Notes'

type Props = {
  version: ResumeVersionDetail
  /** The version before in the same language, once it is read. */
  previous: ResumeVersionDetail | undefined
  review: Review
  /** The bullets as they are now on the screen: the issues are named by them. */
  chosen: Chosen
}

/**
 * What the validator found, as a whole, with the way to each thing. It never
 * stops the download: the user signs the resume.
 */
export function Found({ version, previous, review, chosen }: Props) {
  const { validation, sent } = version
  return (
    <div className="mt-4 space-y-1.5 border-t-2 border-sheet-ink pt-3">
      {validation ? (
        <Issues version={version} issues={validation.issues} review={review} chosen={chosen} />
      ) : (
        <p>Not checked: it was written before resumes were checked.</p>
      )}
      {!sent && (
        <p>
          {validation
            ? 'Nothing else is checked: read it before sending it.'
            : 'Read it before sending it.'}
        </p>
      )}
      {previous && <Comparison previous={previous} review={review} />}
    </div>
  )
}

function Issues({ version, issues, review, chosen }: Omit<Props, 'previous'> & { issues: Issue[] }) {
  if (issues.length === 0) {
    return <p>The validator found nothing: every number and named technology is in your facts.</p>
  }
  // One of something that is not on the screen is only here.
  const marked = issues.every(({ field }) => review.issues.has(field))
  const count = `${issues.length} ${issues.length === 1 ? 'issue' : 'issues'}`
  const listOf = (severity: Issue['severity']) =>
    issues
      .filter((issue) => issue.severity === severity)
      .map(({ field, message }) => ({
        field,
        name: place(field, version.facts, chosen),
        linked: review.issues.has(field),
        message,
      }))
  return (
    <>
      <p>{`The validator found ${count}${marked ? ', each next to what it is about' : ''}.`}</p>
      <div className="space-y-[9px] pt-1.5 pb-1.5">
        <List
          title={TITLES.blocking}
          items={listOf('blocking')}
          className="border-2 border-l-[10px] border-[#6f2a3d] pl-3.5 [&_h3]:text-[#6f2a3d]"
        />
        <List
          title={TITLES.warning}
          items={listOf('warning')}
          className="border-2 border-dashed border-[#55584a] pl-[22px]"
        />
      </div>
      <p className="font-bold">None of this stops the download.</p>
    </>
  )
}

type ListProps = {
  title: string
  items: { field: string; name: string; linked: boolean; message: string }[]
  className: string
}

function List({ title, items, className }: ListProps) {
  const id = useId()
  if (items.length === 0) return null
  return (
    <div className={`bg-[#e6e6d5] pt-[9px] pr-3.5 pb-2.5 ${className}`}>
      <h3 id={id} className="font-office! text-[length:inherit] leading-[inherit]! font-bold!">
        {title}
      </h3>
      <ul aria-labelledby={id} className="mt-[3px]">
        {/* By position: the list never changes, and two issues may be alike. */}
        {items.map(({ field, name, linked, message }, index) => (
          <li key={index} className="py-[3px]">
            {linked ? (
              <ToField field={field}>{name}</ToField>
            ) : (
              <span className="font-bold">{name}</span>
            )}
            : {message}
          </li>
        ))}
      </ul>
    </div>
  )
}

/** Which version this one is compared with, and the projects it no longer has. */
function Comparison({ previous, review }: { previous: ResumeVersionDetail; review: Review }) {
  const when = day(previous.created_at)
  if (!review.changes) {
    return (
      <p className="text-[#3c3f34]">{`Not compared with the version of ${when}: your facts changed since.`}</p>
    )
  }
  const names = new Map(previous.facts.projects.map(({ id, name }) => [id, name]))
  const gone = review.changes.droppedProjects.map((id) => names.get(id) ?? `Project ${id}`)
  return (
    <div className="text-[#3c3f34]">
      <p>{`Compared with the version of ${when}.`}</p>
      {gone.length > 0 && <p>{`No longer in it: ${gone.join(', ')}.`}</p>}
    </div>
  )
}
