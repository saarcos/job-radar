import { useEffect, useRef } from 'react'
import { useNavigate, useOutletContext, useParams } from 'react-router'

import { type JobDetail as Job, type Match, messageOf, sentence } from '../api/client'
import { useJob, useRemoveHandpicked } from '../api/queries'
import { type Applying, useApplying } from '../applying'
import { BareColumns, Columns } from '../components/Columns'
import { Description } from '../components/Description'
import { JobApplication } from '../components/JobApplication'
import { JobResume } from '../components/JobResume'
import { goToList, LIST } from '../components/JobList'
import { BigTerminal, EmptyDesk } from '../components/office/BigTerminal'
import { Cursor, typedAt, typing, Words } from '../components/office/Typed'
import { PostingSummary } from '../components/PostingSummary'
import { Press } from '../components/Press'
import { Stamp } from '../components/Stamp'
import { day, daysSince, LANGUAGES, placeText, sourceName, wordCount, words } from '../format'
import type { JobsContext } from './Jobs'

const NOTHING = 'No posting open.'
const PICK = '< Pick one from the list.'
const STEADY = 'Looking for work is the job. Unpaid, but steady.'

/** The terminal waits on the empty desk, and points to the list if it has something. */
export function NoJobOpen() {
  const { empty } = useOutletContext<JobsContext>()
  const pickAt = typing(NOTHING)
  const steadyAt = pickAt + (empty ? 0 : typing(PICK))
  return (
    <BareColumns>
      <EmptyDesk>
        <BigTerminal
          picture="Your terminal, on the empty desk, with a blank sheet sticking out of it"
          blank
          says={empty ? NOTHING + STEADY : NOTHING + PICK + STEADY}
        >
          <div className="space-y-2">
            <p>
              <Words text={NOTHING} />
            </p>
            {!empty && (
              <p>
                <a
                  href={`#${LIST}`}
                  onClick={(event) => {
                    // The address stays: the browser would add it to the history.
                    event.preventDefault()
                    goToList()
                  }}
                  {...typedAt(pickAt)}
                >
                  {PICK}
                </a>
              </p>
            )}
            <p>
              <Words text={STEADY} after={steadyAt} />
              <Cursor after={steadyAt + typing(STEADY)} />
            </p>
          </div>
        </BigTerminal>
      </EmptyDesk>
    </BareColumns>
  )
}

export function JobDetail() {
  const { id } = useParams()
  const job = useJob(Number(id))

  if (job.error) {
    return (
      <Columns>
        <p role="alert" className="p-6 text-danger">
          {messageOf(job.error)}
        </p>
      </Columns>
    )
  }
  if (!job.data) {
    return (
      <Columns loading>
        <p className="p-6">Loading</p>
      </Columns>
    )
  }
  // The key starts each posting afresh: scrolled to the top, and not yet marked.
  return <OpenJob key={job.data.id} job={job.data} now={job.dataUpdatedAt} />
}

function OpenJob({ job, now }: { job: Job; now: number }) {
  const { mark, statusOf, say } = useOutletContext<JobsContext>()
  const applying = useApplying(job, () => say('applied'))
  const status = statusOf(job)

  // Opening it is seeing it. Once per opening: if it cannot be stored, the
  // posting is new again, and trying on every render would never end.
  const marked = useRef(false)
  useEffect(() => {
    if (marked.current) return
    marked.current = true
    // What the user marked, not what came with the posting: one just dismissed
    // may be shown from memory, from when it was new, and would be brought back.
    if (status === 'new') mark(job, 'seen')
  }, [job, status, mark])

  return (
    <Columns
      side={
        <>
          <JobResume job={job} />
          <JobApplication job={job} applying={applying} say={say} />
        </>
      }
    >
      <article>
        <div className="px-[22px] pt-2.5 pb-5">
          <h2 className="max-w-[1000px] text-[26px] leading-[1.04] text-pretty">{job.title}</h2>
          <div className="mt-1.5 flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-base leading-tight font-semibold">{job.company}</p>
              <p className="mt-0.5">{whatItSays(job).join(' ')}</p>
              <OtherListings job={job} />
            </div>
            <div className="relative h-[66px] w-[282px] shrink-0">
              <Stamp
                name="evaluated"
                className="absolute -top-0.5 left-0 w-[122px] -rotate-4 bg-stamp"
              />
              <Stamp
                name="humans"
                className="absolute top-5 left-[115px] w-[166px] rotate-3 bg-stamp"
              />
            </div>
          </div>
          {!job.is_open && (
            <p className="mt-1.5 font-semibold text-danger">
              Closed: no source lists this posting anymore.
            </p>
          )}
          <Figures job={job} now={now} />
          {job.match && (
            <div className="mt-2.5 grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-6">
              <Technologies title="On your file" names={job.match.on_file} />
              <Technologies title="Not on file" names={job.match.not_on_file} />
            </div>
          )}
          <PostingSummary job={job} />
          <Original job={job} />
          {!job.application && (
            <p className="mt-5 text-center">Both options are recorded the same way.</p>
          )}
        </div>
        <Actions job={job} applying={applying} />
      </article>
    </Columns>
  )
}

/** Only what the sources say, each thing as a sentence: most postings have no salary nor level. */
function whatItSays(job: Job): string[] {
  const mode = job.remote_modality
  // As a place, 'Remote' says no more than a work mode that already does.
  const place = job.region_hint === 'Remote' && mode?.includes('remote') ? null : job.region_hint
  return [
    // What its text says of the place wins over what its source does.
    [mode && words(mode), job.place ? null : place].filter(Boolean).join(', '),
    job.place && placeText(job.place),
    job.seniority_hint && words(job.seniority_hint),
    job.language && LANGUAGES[job.language],
    job.salary_raw && `Salary ${job.salary_raw}`,
    job.expires_at && `Expires ${day(job.expires_at)}`,
  ].flatMap((text) => (text ? `${sentence(text)}.` : []))
}

function Figures({ job, now }: { job: Job; now: number }) {
  const figures: [string, string | number | null][] = [
    ['Applicants', job.applications_count],
    ['Days posted', job.posted_at && daysSince(job.posted_at, now)],
    ['Years asked', job.years && `${job.years.most}+`],
    ['Match', job.match && `${percentage(job.match)}%`],
    ['Chance of reply', '0%'],
  ]
  return (
    <dl
      role="group"
      aria-label="Facts"
      className="mt-1.5 flex justify-between gap-3 border-y-2 border-ink py-1"
    >
      {figures.map(
        ([name, value]) =>
          value !== null && (
            <div key={name}>
              <dt>{name}</dt>
              <dd className="mt-px font-display text-[33px] leading-none font-extrabold">
                {value}
              </dd>
            </div>
          ),
      )}
    </dl>
  )
}

/** Of the technologies the posting names, how many are on file. */
const percentage = ({ on_file, not_on_file }: Match): number =>
  Math.round((100 * on_file.length) / (on_file.length + not_on_file.length))

const Technologies = ({ title, names }: { title: string; names: string[] }) => (
  <div>
    <p className="font-bold">
      {title}: {names.length}
    </p>
    {names.length > 0 && <p className="mt-0.5">{names.join(', ')}.</p>}
  </div>
)

/** The sentences that the place and the years come from, for the user to judge. */
const quotesOf = ({ place, years }: Job): string[] => [
  ...(place ? [place.quote] : []),
  ...(years?.quotes ?? []),
]

/** The description as its source gives it, pinned to the sheet. */
function Original({ job }: { job: Job }) {
  const text = job.description_md
  const about = [
    job.posted_at && day(job.posted_at),
    text && `${wordCount(text).toLocaleString('en')} words`,
  ].filter(Boolean)
  return (
    <section
      aria-label="Copy of original posting"
      className="relative mt-5 mr-1 border-2 border-[#55584a] bg-white shadow-[4px_4px_0_#b4b59c,4px_4px_0_2px_#55584a]"
    >
      <span
        aria-hidden="true"
        className="absolute -top-2 left-[26px] h-1.5 w-10 -rotate-9 bg-line shadow-[inset_0_2px_0_#98a190,0_2px_0_#8f907a]"
      />
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 border-b-2 border-[#55584a] px-5 pt-3 pb-2.5">
        <h3 className="text-[26px]">Copy of original posting</h3>
        {about.length > 0 && <p>{about.join(', ')}</p>}
      </div>
      <Description
        text={text}
        quotes={quotesOf(job)}
        className="prose-paper max-w-[640px] px-5 pt-4 pb-6 text-[15px] leading-[1.7]"
      />
    </section>
  )
}

/** What the user can do with the posting, always in sight. */
function Actions({ job, applying }: { job: Job; applying: Applying }) {
  const { mark, statusOf, dismiss, say, search } = useOutletContext<JobsContext>()
  const navigate = useNavigate()
  const removing = useRemoveHandpicked(job.id, () => {
    say('removed')
    navigate(`/${search}`)
  })
  const dismissed = statusOf(job) === 'dismissed'
  const [best] = listings(job)
  const error = applying.error ?? removing.error
  return (
    <div className="paper sticky bottom-0 border-t-2 border-ink bg-sheet px-[22px] pt-[5px] pb-2">
      {error && (
        <p role="alert" className="pb-1 text-danger">
          {messageOf(error)}
        </p>
      )}
      <div className="flex items-end gap-3.5">
        <Press
          className="w-[212px]"
          disabled={job.application !== null || !applying.ready}
          onClick={applying.apply}
        >
          {job.application ? 'Marked as applied' : 'Mark as applied'}
        </Press>
        {/* With an application it is in no list: there is nothing to dismiss it from. */}
        {!job.application && (
          <Press onClick={() => (dismissed ? mark(job, 'seen') : dismiss(job))}>
            {dismissed ? 'Restore' : 'Dismiss'}
          </Press>
        )}
        {/* No sync closes what was sent by hand: without this, it would stay forever. */}
        {!job.application && job.sources.includes('linkedin') && (
          <Press disabled={removing.isPending} onClick={() => removing.mutate()}>
            Remove
          </Press>
        )}
        {best && <Listing {...best} className="mb-2.5 ml-auto text-right" />}
      </div>
    </div>
  )
}

/** The listings but the best one, which is next to the buttons. */
function OtherListings({ job }: { job: Job }) {
  const [, ...others] = listings(job)
  if (others.length === 0) return null
  return (
    <p className="mt-0.5 flex flex-wrap gap-x-4">
      {others.map((listing) => (
        <Listing key={listing.url} {...listing} />
      ))}
    </p>
  )
}

/** Where it is listed, best source first; a source can list it twice. */
const listings = (job: Job) =>
  job.sightings.map(({ source, url }, index) => {
    const before = job.sightings.slice(0, index).filter((other) => other.source === source)
    const which = before.length > 0 ? ` (${before.length + 1})` : ''
    return { url, name: `Open in ${sourceName(source)}${which}` }
  })

const Listing = ({ url, name, className = '' }: { url: string; name: string; className?: string }) => (
  <a href={url} target="_blank" rel="noreferrer" className={`underline ${className}`}>
    {name}
  </a>
)
