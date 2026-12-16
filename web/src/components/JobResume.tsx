import { useState } from 'react'

import { type JobDetail, type Language, messageOf } from '../api/client'
import { useResume } from '../api/queries'
import { day } from '../format'

const LANGUAGES: [Language, string][] = [
  ['en', 'English'],
  ['es', 'Spanish'],
]

/**
 * The resume adapted to the posting. Getting one costs nothing if there is
 * one in that language; if not, and to regenerate, a model writes it.
 */
export function JobResume({ job }: { job: JobDetail }) {
  // '' when the posting has none: the API then uses the language of the facts.
  const [language, setLanguage] = useState<Language | ''>(job.language ?? '')
  const resume = useResume(job.id)
  const written = resume.data

  const ask = (regenerate: boolean) => resume.mutate({ language: language || null, regenerate })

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
            // What is shown is the resume in the language before.
            resume.reset()
          }}
          className="rounded border border-muted/50 bg-transparent px-2 py-1.5"
        >
          {job.language === null && <option value="">Language of your facts</option>}
          {LANGUAGES.map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
        {!written && (
          <button
            type="button"
            disabled={resume.isPending}
            onClick={() => ask(false)}
            className="rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
          >
            {resume.isPending ? 'Writing' : 'Get resume'}
          </button>
        )}
      </div>
      {resume.isPending && (
        <p className="mt-2 text-sm text-muted">
          If there is none yet, a model writes it: this can take a minute.
        </p>
      )}
      {resume.error && (
        <p role="alert" className="mt-2 text-danger">
          {messageOf(resume.error)}
        </p>
      )}
      {written && (
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <a
            href={`/api/resume-versions/${written.id}.pdf`}
            download
            className="rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light"
          >
            Download PDF
          </a>
          <button
            type="button"
            disabled={resume.isPending}
            onClick={() => ask(true)}
            className="rounded border border-muted/50 px-4 py-2 font-medium hover:bg-pane disabled:opacity-60"
          >
            {resume.isPending ? 'Writing' : 'Regenerate'}
          </button>
          <p className="text-sm text-muted">
            Written by {written.model ?? 'hand'} on {day(written.created_at)}
            {!written.generated && '; it was already there: nothing was spent'}. Read it before
            sending it: nothing checks it yet.
          </p>
        </div>
      )}
    </section>
  )
}
