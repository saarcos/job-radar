import { useState } from 'react'
import { Link, useLocation, useParams } from 'react-router'

import { ApiError, messageOf, type ResumeVersionDetail } from '../api/client'
import {
  useEditVersion,
  useJob,
  useResume,
  useRewriteInterest,
  useVersion,
  useVersions,
} from '../api/queries'
import { Description } from '../components/Description'
import { EvaluatorWindow } from '../components/Evaluator'
import { useDraft, useLeaving } from '../components/form/DraftForm'
import { Problems } from '../components/form/Field'
import { LeaveSheet } from '../components/office/LeaveSheet'
import { COLUMN, NightOffice } from '../components/office/NightOffice'
import { PROBLEM, SHEET } from '../components/office/paper'
import { StepTitle } from '../components/office/StepTitle'
import { TerminalStrip } from '../components/office/TerminalStrip'
import { Stamp } from '../components/Stamp'
import { day, LANGUAGES } from '../format'
import { compared, fieldsShown, issuesAt, previousOf, type Review } from '../resume'
import { ContentFields } from './version/ContentFields'
import { Desk } from './version/Desk'
import { toBody, toDraft, withIds } from './version/draft'
import { Found } from './version/Found'
import { aboutVersion, evaluatorSays, NOTE } from './version/lines'
import { ToField } from './version/Notes'
import { WhyThem } from './version/WhyThem'

/** A resume adapted to a posting, read next to the facts it came from, the posting and who will read it. */
export function ResumeVersion() {
  const { id } = useParams()
  const version = useVersion(Number(id))

  return (
    <NightOffice page="Postings" columns="grid-cols-[minmax(0,1fr)_540px]">
      {version.data ? (
        // The key starts each version afresh, scrolled to the top.
        <OpenVersion key={version.data.id} version={version.data} />
      ) : (
        <main className={`${SHEET} mt-7 self-start justify-self-start`}>
          {version.error ? (
            <p role="alert" className={`${PROBLEM} mt-0`}>
              {messageOf(version.error)}
            </p>
          ) : (
            <p>Loading</p>
          )}
        </main>
      )}
    </NightOffice>
  )
}

/** The resume on the left; on the right, who will read it and the posting. Each side has its own scroll. */
function OpenVersion({ version }: { version: ResumeVersionDetail }) {
  const { facts, validation, sent } = version
  const { state } = useLocation()
  const job = useJob(version.job_posting_id)
  const versions = useVersions(version.job_posting_id)
  const previous = useVersion(versions.data && previousOf(versions.data, version)?.id).data
  const saving = useEditVersion(version.id)
  const { draft, change, submit, take, unsaved } = useDraft({
    stored: version,
    toDraft,
    toBody,
    saving,
    rebase: withIds,
  })
  const leaving = useLeaving(unsaved)
  const regenerate = useResume(version.job_posting_id)
  const rewrite = useRewriteInterest(version)
  const [note, setNote] = useState('')

  // A model may store it at any time, also for one who left and came back. Not
  // while it is being saved: what was sent is not what is in the box.
  const [interest, setInterest] = useState(version.content.interest)
  if (interest !== version.content.interest && !saving.isPending) {
    setInterest(version.content.interest)
    take('interest', version.content.interest)
  }

  // What it is compared with is what is stored, and not the draft: Before is
  // always what the version before said.
  const review: Review = {
    // By the draft: what is left out takes with it what was found there.
    issues: issuesAt(validation?.issues ?? [], fieldsShown(facts, draft)),
    language: facts.profile?.facts_language,
    edited: version.edited_at !== null,
    changes: previous ? compared(previous, version) : null,
  }

  return (
    <>
      <div className="relative min-w-0">
        <main className={COLUMN}>
          <div className="pt-7 pr-1.5 pb-6">
            <TerminalStrip says={aboutVersion(version, regenerate.isPending || rewrite.writing)} />
            <form onSubmit={submit}>
              <section aria-label="This version" className={SHEET}>
                <Link
                  to={`/jobs/${version.job_posting_id}`}
                  className="inline-block py-[3px] underline underline-offset-[3px]"
                >
                  Back to the posting
                </Link>
                <div className="mt-1.5 flex items-start justify-between gap-5">
                  <div className="min-w-0">
                    <StepTitle focused={state?.toTitle === true}>
                      {job.data ? `Resume for ${job.data.company}` : 'Resume'}
                    </StepTitle>
                    <p className="mt-2 text-[#3c3f34]">{about(version)}</p>
                  </div>
                  {sent && (
                    <Stamp
                      name="record"
                      className="mt-0.5 -mr-1.5 w-[226px] shrink-0 -rotate-5 bg-[#68460f]"
                    />
                  )}
                </div>
                {sent && (
                  <div className="mt-3.5 border-[3px] border-sheet-ink px-4 pt-[11px] pb-[13px] text-[15px]">
                    <p className="text-[17px] leading-[1.35] font-bold">
                      You sent this resume, so it stays as it is.
                    </p>
                    <p>
                      <ToField field={NOTE}>Regenerate</ToField> writes another version.
                    </p>
                  </div>
                )}
                <Found version={version} previous={previous} review={review} chosen={draft} />
              </section>
              <Problems value={saving.error instanceof ApiError ? saving.error.problems : []}>
                <ContentFields version={version} draft={draft} onChange={change} review={review} />
                <WhyThem
                  version={version}
                  company={job.data?.company}
                  value={draft.interest}
                  onChange={(text) => change({ interest: text })}
                  review={review}
                  rewrite={rewrite}
                  unsaved={unsaved || saving.isPending}
                  regenerating={regenerate.isPending}
                />
              </Problems>
              <Desk
                version={version}
                saving={saving}
                unsaved={unsaved}
                rewriting={rewrite.writing}
                regenerate={regenerate}
                note={note}
                onNote={setNote}
              />
            </form>
          </div>
        </main>
        {leaving && (
          <LeaveSheet
            {...leaving}
            about="What you wrote here is stored only when you save it. The version stays as it was."
            className="absolute bottom-3.5 left-0 z-10 w-full max-w-[770px]"
          />
        )}
      </div>
      <aside aria-label="Posting" className="flex min-h-0 min-w-0 flex-col pt-7">
        <EvaluatorWindow size="wide" says={evaluatorSays(version, unsaved)} />
        <div
          role="region"
          aria-label="Text of the posting"
          // It has nothing to focus inside, and it has to be scrolled with the keyboard too.
          tabIndex={0}
          className="paper min-h-0 overflow-y-auto overscroll-contain bg-[#e2e2cf] px-[26px] pt-[18px] pb-[30px] [scrollbar-color:#6d7060_transparent] [scrollbar-width:thin] focus-visible:-outline-offset-[5px]"
        >
          {job.data ? (
            <>
              <h2 className="text-[26px] leading-[1.06] text-pretty">{job.data.title}</h2>
              <Description
                text={job.data.description_md}
                className="prose-paper mt-3 text-[14.5px] leading-[1.55]"
              />
            </>
          ) : (
            <p role={job.error ? 'alert' : undefined}>
              {job.error ? messageOf(job.error) : 'Loading'}
            </p>
          )}
        </div>
      </aside>
    </>
  )
}

/** In which language, and who wrote it when. */
function about(version: ResumeVersionDetail): string {
  const edited = version.edited_at ? `; edited on ${day(version.edited_at)}` : ''
  return `In ${LANGUAGES[version.language]}. Written by ${version.model ?? 'hand'} on ${day(version.created_at)}${edited}.`
}
