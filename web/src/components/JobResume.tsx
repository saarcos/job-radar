import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { type JobDetail, type Language, messageOf } from '../api/client'
import { useFacts, useResume, useVersions } from '../api/queries'
import { LANGUAGES } from '../format'

/**
 * The resume adapted to the posting, in the language chosen: the one there is,
 * opened at no cost, or one a model writes, opened once it is written.
 */
export function JobResume({ job }: { job: JobDetail }) {
  // '' when the posting has none: the API then uses the language of the facts.
  const [language, setLanguage] = useState<Language | ''>(job.language ?? '')
  const versions = useVersions(job.id)
  // Only to know which resume is the one in the language of the facts.
  const facts = useFacts(language === '')
  const resume = useResume(job.id)
  const navigate = useNavigate()

  const wanted = language || facts.data?.profile?.facts_language
  // The newest first: the first one is the current one.
  const current = versions.data?.find((version) => version.language === wanted)
  const ready = versions.data !== undefined && !facts.isLoading
  const error = versions.error ?? resume.error

  function ask() {
    resume.mutate(
      { language: language || null, regenerate: false },
      { onSuccess: ({ id }) => navigate(`/resume-versions/${id}`) },
    )
  }

  return (
    <section aria-label="Resume" className="mt-6 border-t border-hover pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="font-semibold">Resume</h3>
        <select
          aria-label="Language"
          value={language}
          disabled={resume.isPending}
          onChange={(event) => {
            setLanguage(event.target.value as Language | '')
            // An error is about the language before.
            resume.reset()
          }}
          className="rounded border border-muted/50 bg-transparent px-2 py-1.5"
        >
          {job.language === null && <option value="">Language of your facts</option>}
          {Object.entries(LANGUAGES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        {ready && current && (
          <>
            <Link
              to={`/resume-versions/${current.id}`}
              className="rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light"
            >
              Open resume
            </Link>
            <a
              href={`/api/resume-versions/${current.id}.pdf`}
              download
              className="rounded border border-muted/50 px-4 py-2 font-medium hover:bg-pane"
            >
              Download PDF
            </a>
          </>
        )}
        {ready && !current && (
          <button
            type="button"
            disabled={resume.isPending}
            onClick={ask}
            className="rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
          >
            {resume.isPending ? 'Writing' : 'Get resume'}
          </button>
        )}
      </div>
      {resume.isPending && (
        <p className="mt-2 text-sm text-muted">
          A model is writing it: this can take a minute.
        </p>
      )}
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {messageOf(error)}
        </p>
      )}
    </section>
  )
}
