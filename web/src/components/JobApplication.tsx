import { useState } from 'react'

import {
  type Application,
  type ApplicationIn,
  type ApplicationStatus,
  deleteApplication,
  type JobDetail,
  messageOf,
  postApplication,
  putApplication,
  type ResumeVersion,
} from '../api/client'
import { useSaveApplication, useVersions } from '../api/queries'
import { orNull } from '../facts'
import { APPLICATION_STATUSES, day, versionName } from '../format'
import { DeleteButton } from './form/DeleteButton'
import { DraftForm } from './form/DraftForm'
import { Select, TextArea } from './form/Field'

/** The user's application to the posting, or the way to record one. */
export function JobApplication({ job }: { job: JobDetail }) {
  const { data: versions } = useVersions(job.id)

  return (
    <section aria-label="Application" className="mt-6 border-t border-hover pt-5">
      <h3 className="font-semibold">Application</h3>
      {job.application ? (
        <Applied key={job.application.id} application={job.application} versions={versions} />
      ) : (
        <NotApplied job={job} versions={versions} />
      )}
    </section>
  )
}

type Versions = {
  /** The resumes adapted to the posting, the newest first; undefined until they arrive. */
  versions: ResumeVersion[] | undefined
}

function NotApplied({ job, versions }: { job: JobDetail } & Versions) {
  const recording = useSaveApplication(job.id, (body: ApplicationIn) =>
    postApplication(job.id, body),
  )
  // Undefined until the user chooses: the newest one is the likely one.
  const [chosen, setChosen] = useState<string>()
  const resume = chosen ?? String(versions?.[0]?.id ?? '')

  return (
    <div className="mt-3 max-w-md space-y-4">
      <ResumeSent versions={versions} value={resume} onChange={setChosen} />
      <button
        type="button"
        // Without the versions, it would record that none was sent.
        disabled={!versions || recording.isPending}
        onClick={() =>
          recording.mutate({ status: 'applied', resume_version_id: toId(resume), notes: null })
        }
        className="rounded border border-muted/50 px-4 py-2 font-medium hover:bg-pane disabled:opacity-60"
      >
        Mark as applied
      </button>
      {recording.error && (
        <p role="alert" className="text-danger">
          {messageOf(recording.error)}
        </p>
      )}
    </div>
  )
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

function Applied({ application, versions }: { application: Application } & Versions) {
  const { id, job_posting_id, history } = application
  const saving = useSaveApplication(job_posting_id, (body: ApplicationIn) =>
    putApplication(id, body),
  )
  const deleting = useSaveApplication<void, void>(job_posting_id, () => deleteApplication(id))

  return (
    <div className="mt-3 max-w-md space-y-4">
      <ol aria-label="History" className="text-sm text-muted">
        {/* By position: it only grows, and at the end. */}
        {history.map(({ status, changed_at }, index) => (
          <li key={index}>{`${APPLICATION_STATUSES[status]}, ${day(changed_at)}`}</li>
        ))}
      </ol>
      <DraftForm
        stored={application}
        toDraft={toDraft}
        toBody={toBody}
        saving={saving}
        actions={() => (
          <DeleteButton what="this application, its notes and its history" deleting={deleting} />
        )}
        className="space-y-4"
      >
        {(draft, change) => (
          <>
            <Select
              label="Status"
              name="status"
              options={Object.entries(APPLICATION_STATUSES)}
              value={draft.status}
              onChange={(status) => change({ status })}
            />
            <ResumeSent
              versions={versions}
              value={draft.resume}
              onChange={(resume) => change({ resume })}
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
    </div>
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

/** The id of the resume chosen; '' is none. */
const toId = (resume: string) => (resume === '' ? null : Number(resume))
