import { useEffect, useRef } from 'react'

import {
  type Application,
  type ApplicationIn,
  type ApplicationStatus,
  deleteApplication,
  type JobDetail,
  putApplication,
  type ResumeVersion,
} from '../api/client'
import { useSaveApplication, useVersions } from '../api/queries'
import { type Applying, toId } from '../applying'
import { orNull } from '../facts'
import { APPLICATION_STATUSES, day, versionName } from '../format'
import { SideSheet } from './Columns'
import { DeleteButton } from './form/DeleteButton'
import { DraftForm } from './form/DraftForm'
import { Select, TextArea } from './form/Field'

type Props = {
  job: JobDetail
  applying: Applying
  /** Have the evaluator reply to a change of status. */
  say: (status: ApplicationStatus) => void
}

/** The user's application to the posting, or the resume it will say was sent. */
export function JobApplication({ job, applying, say }: Props) {
  const { data: versions } = useVersions(job.id)
  const { application } = job

  // It is recorded with a button that is far from here, and this may be out of
  // sight: what was recorded, with which resume, is brought into view.
  const sheet = useRef<HTMLElement>(null)
  const before = useRef(application)
  useEffect(() => {
    if (application && !before.current) sheet.current?.scrollIntoView({ block: 'nearest' })
    before.current = application
  }, [application])

  return (
    <SideSheet ref={sheet} aria-label="Application">
      <h2 className="mb-2 text-3xl leading-none">Application</h2>
      {application ? (
        <Applied key={application.id} application={application} versions={versions} say={say} />
      ) : (
        <ResumeSent versions={versions} value={applying.resume} onChange={applying.choose} />
      )}
    </SideSheet>
  )
}

type Versions = {
  /** The resumes adapted to the posting, the newest first; undefined until they arrive. */
  versions: ResumeVersion[] | undefined
}

type Draft = { status: string; resume: string; notes: string }

const toDraft = ({ status, resume_version_id, notes }: Application): Draft => ({
  status,
  resume: String(resume_version_id ?? ''),
  notes: notes ?? '',
})

const toBody = ({ status, resume, notes }: Draft): ApplicationIn => ({
  // Never empty when it is sent: the form requires one.
  status: status as ApplicationStatus,
  resume_version_id: toId(resume),
  notes: orNull(notes),
})

type AppliedProps = Versions & Pick<Props, 'say'> & { application: Application }

function Applied({ application, versions, say }: AppliedProps) {
  const { id, job_posting_id, history, status: stored } = application
  const saving = useSaveApplication(job_posting_id, (body: ApplicationIn) =>
    putApplication(id, body),
  )
  const deleting = useSaveApplication<void, void>(job_posting_id, () => deleteApplication(id))

  return (
    <>
      <DraftForm
        stored={application}
        toDraft={toDraft}
        toBody={toBody}
        saving={saving}
        onSaved={({ status }) => {
          if (status !== stored) say(status)
        }}
        actions={() => (
          <DeleteButton what="this application, its notes and its history" deleting={deleting} />
        )}
        className="space-y-3"
      >
        {(draft, change) => (
          <>
            <ResumeSent
              versions={versions}
              value={draft.resume}
              onChange={(resume) => change({ resume })}
            />
            <Select
              label="Status"
              name="status"
              options={Object.entries(APPLICATION_STATUSES)}
              value={draft.status}
              onChange={(status) => change({ status })}
            />
            <TextArea
              label="Notes"
              name="notes"
              optional
              value={draft.notes}
              onChange={(notes) => change({ notes })}
            />
          </>
        )}
      </DraftForm>
      <h3 className="mt-3.5 border-t-2 border-ink pt-2.5 text-xl leading-none">History</h3>
      <ol aria-label="History" className="mt-1">
        {/* By position: it only grows, and at the end. */}
        {history.map(({ status, changed_at }, index) => (
          <li key={index}>{`${APPLICATION_STATUSES[status]}, ${day(changed_at)}`}</li>
        ))}
      </ol>
    </>
  )
}

type ResumeSentProps = Versions & { value: string; onChange: (id: string) => void }

const ResumeSent = ({ versions = [], value, onChange }: ResumeSentProps) => (
  <Select
    label="Resume sent"
    name="resume_version_id"
    optional
    empty="No resume recorded"
    options={versions.map((version) => [String(version.id), versionName(version)])}
    value={value}
    onChange={onChange}
  />
)
