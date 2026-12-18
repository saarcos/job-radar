import { Link, useNavigate, useParams } from 'react-router'

import { messageOf, type ResumeVersionDetail } from '../api/client'
import { useJob, useResume, useVersion, useVersions } from '../api/queries'
import { Description } from '../components/Description'
import { Header } from '../components/Header'
import { day, LANGUAGES } from '../format'
import { previousOf } from '../resume'
import { Content } from './version/Content'

/** A resume adapted to a posting, read next to the facts it came from and the posting. */
export function ResumeVersion() {
  const { id } = useParams()
  const version = useVersion(Number(id))

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Postings" />
      {version.data ? (
        // The key starts each version afresh, scrolled to the top.
        <OpenVersion key={version.data.id} version={version.data} />
      ) : (
        <p
          role={version.error ? 'alert' : undefined}
          className={`p-8 ${version.error ? 'text-danger' : 'text-muted'}`}
        >
          {version.error ? messageOf(version.error) : 'Loading'}
        </p>
      )}
    </div>
  )
}

/** The resume on the left and the posting on the right, each with its own scroll. */
function OpenVersion({ version }: { version: ResumeVersionDetail }) {
  const job = useJob(version.job_posting_id)
  const versions = useVersions(version.job_posting_id)
  const previous = useVersion(versions.data && previousOf(versions.data, version)?.id)

  return (
    <div className="flex min-h-0 flex-1">
      <main className="min-w-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
        <div className="max-w-3xl space-y-6">
          <div>
            <Link to={`/jobs/${version.job_posting_id}`} className="text-muted underline">
              Back to the posting
            </Link>
            <h2 className="mt-3 text-2xl font-semibold">
              {job.data ? `Resume for ${job.data.company}` : 'Resume'}
            </h2>
          </div>
          <Actions version={version} />
          <Content version={version} previous={previous.data} />
        </div>
      </main>
      <aside
        aria-label="Posting"
        className="hidden w-2/5 shrink-0 overflow-y-auto bg-pane px-8 py-6 md:block"
      >
        {job.data && (
          <>
            <h3 className="text-lg font-semibold text-balance">{job.data.title}</h3>
            <Description text={job.data.description_md} className="mt-4" />
          </>
        )}
      </aside>
    </div>
  )
}

/** Who wrote it, its PDF, and writing it again. */
function Actions({ version }: { version: ResumeVersionDetail }) {
  const regenerate = useResume(version.job_posting_id)
  const navigate = useNavigate()
  const edited = version.edited_at ? `; edited on ${day(version.edited_at)}` : ''

  return (
    <div className="space-y-2">
      <p className="text-sm text-muted">
        {`In ${LANGUAGES[version.language]}. Written by ${version.model ?? 'hand'} on ${day(version.created_at)}${edited}.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={`/api/resume-versions/${version.id}.pdf`}
          download
          className="rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light"
        >
          Download PDF
        </a>
        <p className="text-sm text-muted">{`${version.pages} ${version.pages === 1 ? 'page' : 'pages'}`}</p>
        <button
          type="button"
          disabled={regenerate.isPending}
          onClick={() =>
            regenerate.mutate(
              { language: version.language, regenerate: true },
              { onSuccess: ({ id }) => navigate(`/resume-versions/${id}`) },
            )
          }
          className="ml-auto rounded border border-muted/50 px-4 py-2 font-medium hover:bg-pane disabled:opacity-60"
        >
          {regenerate.isPending ? 'Writing' : 'Regenerate'}
        </button>
      </div>
      {regenerate.isPending && (
        <p className="text-sm text-muted">A model is writing it again: this can take a minute.</p>
      )}
      {regenerate.error && (
        <p role="alert" className="text-danger">
          {messageOf(regenerate.error)}
        </p>
      )}
    </div>
  )
}
