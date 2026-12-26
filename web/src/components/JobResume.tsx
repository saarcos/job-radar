import { useState } from 'react'
import { Link, useNavigate } from 'react-router'

import { type Facts, type JobDetail, type Language, messageOf } from '../api/client'
import { useFacts, useModel, useResume, useSpend, useVersion, useVersions } from '../api/queries'
import { isEmpty } from '../facts'
import { dollars, LANGUAGES } from '../format'
import { SideSheet } from './Columns'
import { NOT_COPIED, useCopy } from './copy'
import { MissingKey } from './MissingKey'
import { Stamp } from './Stamp'

/**
 * The resume adapted to the posting, in the language chosen: the one there is,
 * opened at no cost, or one a model writes, opened once it is written.
 */
export function JobResume({ job }: { job: JobDetail }) {
  // '' when the posting has none: the API then uses the language of the facts.
  const [language, setLanguage] = useState<Language | ''>(job.language ?? '')
  const versions = useVersions(job.id)
  const facts = useFacts()
  const model = useModel('resume')
  const spend = useSpend()
  const resume = useResume(job.id)
  const navigate = useNavigate()

  const wanted = language || facts.data?.profile?.facts_language
  // The newest first: the first one is the current one.
  const current = versions.data?.find((version) => version.language === wanted)
  const interest = useVersion(current?.id).data?.content.interest ?? ''
  const { copy, copied, failed } = useCopy(interest)
  const ready = versions.data !== undefined && !facts.isLoading && !model.isLoading
  const missing = facts.data && missingIn(facts.data)
  const noKey = model.data?.ready === false
  const error = versions.error ?? resume.error
  const average = spend.data?.average_resume_usd

  function ask() {
    resume.mutate(
      { language: language || null, regenerate: false },
      { onSuccess: ({ id }) => navigate(`/resume-versions/${id}`) },
    )
  }

  return (
    <SideSheet aria-label="Draft">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-3xl leading-none whitespace-nowrap">
          {ready && !current ? 'No draft' : 'Draft'}
        </h2>
        {current && (
          <Stamp name="drafted" className="-mt-1.5 -mr-1.5 -mb-2 w-[148px] -rotate-4 bg-stamp" />
        )}
      </div>
      <label className="mt-2.5 flex items-center justify-between gap-2">
        Resume language
        <select
          value={language}
          disabled={resume.isPending}
          onChange={(event) => {
            setLanguage(event.target.value as Language | '')
            // An error is about the language before.
            resume.reset()
          }}
          className="h-9 w-[132px] min-w-0 border-2 border-[#55584a] bg-[#c9cab5] px-2"
        >
          {job.language === null && <option value="">Language of your facts</option>}
          {Object.entries(LANGUAGES).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
      {ready && current && (
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <Link to={`/resume-versions/${current.id}`} className={KEY}>
            Open resume
          </Link>
          <a href={`/api/resume-versions/${current.id}.pdf`} download className={KEY}>
            Download PDF
          </a>
          {interest && (
            <button type="button" onClick={copy} className={`col-span-2 ${KEY}`}>
              {copied ? 'Copied' : 'Copy why them'}
            </button>
          )}
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-2 text-danger">
          {NOT_COPIED}
        </p>
      )}
      {ready && !current && missing && (
        <p className="mt-2.5">
          {missing.text}{' '}
          <Link to={missing.to} className="font-bold underline">
            {missing.link}
          </Link>
        </p>
      )}
      {ready && !current && !missing && noKey && (
        <p className="mt-2.5">
          There is no key for the model that writes it. <MissingKey model={model.data!} />
        </p>
      )}
      {ready && !current && !missing && !noKey && (
        <button
          type="button"
          disabled={resume.isPending}
          onClick={ask}
          className={`mt-2.5 w-full ${KEY}`}
        >
          {resume.isPending ? 'Writing' : 'Adapt resume'}
        </button>
      )}
      {resume.isPending && <p className="mt-2">A model is writing it: this can take a minute.</p>}
      {error && (
        <p role="alert" className="mt-2 text-danger">
          {messageOf(error)}
        </p>
      )}
      <dl className="mt-2.5 space-y-0.5">
        <Line name="Sentences written by you" value="0" />
        {job.spent_usd !== null && (
          <Line name="Spent on this posting" value={dollars(job.spent_usd)} />
        )}
      </dl>
      <p className="mt-2 border-t-2 border-ink pt-2">
        Your machine rewrites it so the other one will accept it.
        {model.data?.local && ' Each attempt is free. Only your graphics card suffers.'}
        {model.data?.local === false &&
          average &&
          ` Each attempt is an API call on your own key: ${dollars(average)}, charged even if you are rejected.`}
      </p>
    </SideSheet>
  )
}

const KEY = 'metal flex min-h-[38px] items-center justify-center px-3 pb-0.5 text-center'

const Line = ({ name, value }: { name: string; value: string }) => (
  <div className="flex justify-between gap-3">
    <dt>{name}</dt>
    <dd className="font-bold">{value}</dd>
  </div>
)

/** What a resume cannot do without, and where the user writes it. The API asks for the same. */
function missingIn(facts: Facts): { text: string; link: string; to: string } | null {
  if (isEmpty(facts)) {
    return { text: 'You have no resume yet.', link: 'Create your resume', to: '/welcome' }
  }
  if (facts.profile === null) {
    return {
      text: 'Your resume has no name yet.',
      link: 'Fill in your profile',
      to: '/resume/profile',
    }
  }
  if (facts.experiences.length + facts.projects.length === 0) {
    return {
      text: 'Your resume has no job or project yet.',
      link: 'Add a job',
      to: '/resume/experiences/new',
    }
  }
  return null
}
