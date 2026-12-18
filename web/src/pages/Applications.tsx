import { Link } from 'react-router'

import { type ApplicationSummary, messageOf } from '../api/client'
import { useApplications } from '../api/queries'
import { Header } from '../components/Header'
import { APPLICATION_STATUSES, day } from '../format'

/**
 * Everything the user applied to, whatever became of its posting. Each one is
 * changed in its posting, and only read here.
 */
export function Applications() {
  const { data: applications, error } = useApplications()

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Applications" />
      <main className="min-h-0 flex-1 overflow-auto px-5 py-6 md:px-10">
        {applications && applications.length > 0 ? (
          <Table applications={applications} />
        ) : (
          <p
            role={error ? 'alert' : undefined}
            className={error ? 'text-danger' : 'text-muted'}
          >
            {error ? messageOf(error) : applications ? NONE : 'Loading'}
          </p>
        )}
      </main>
    </div>
  )
}

const NONE = 'No applications yet. Open a posting and press Mark as applied.'

const COLUMNS = ['Posting', 'Company', 'Status', 'Applied', 'Resume sent']

function Table({ applications }: { applications: ApplicationSummary[] }) {
  return (
    <table aria-label="Applications" className="w-full max-w-5xl text-left">
      <thead className="text-sm text-muted">
        <tr>
          {COLUMNS.map((column) => (
            <th key={column} scope="col" className="py-2 pr-6 font-medium">
              {column}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {applications.map((application) => (
          <Row key={application.id} application={application} />
        ))}
      </tbody>
    </table>
  )
}

function Row({ application }: { application: ApplicationSummary }) {
  const { job_posting_id, title, company, is_open, status, applied_at } = application
  const resume = application.resume_version_id
  return (
    <tr className="border-t border-hover align-baseline">
      <td className="py-3 pr-6">
        <Link to={`/jobs/${job_posting_id}`} className="font-medium underline">
          {title}
        </Link>
        {!is_open && <span className="text-sm text-danger"> Closed</span>}
      </td>
      <td className="py-3 pr-6">{company}</td>
      <td className="py-3 pr-6">{APPLICATION_STATUSES[status]}</td>
      <td className="py-3 pr-6 whitespace-nowrap">{day(applied_at)}</td>
      <td className="py-3 whitespace-nowrap">
        {resume === null ? (
          <span className="text-muted">Not recorded</span>
        ) : (
          <Link to={`/resume-versions/${resume}`} className="underline">
            {`Version ${resume}`}
          </Link>
        )}
      </td>
    </tr>
  )
}
