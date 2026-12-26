import { useEffect, useId, useRef, useState } from 'react'

import { ADVICE } from '../../advice'
import { ApiError, type FactsDraft, postFirstFacts, sentence } from '../../api/client'
import { useModel, useSaveFacts } from '../../api/queries'
import { certificationDraft, CertificationFields } from '../../components/facts/CertificationFields'
import { educationDraft, EducationFields } from '../../components/facts/EducationFields'
import { experienceDraft, ExperienceFields } from '../../components/facts/ExperienceFields'
import { ProfileFields } from '../../components/facts/ProfileFields'
import { projectDraft, ProjectFields } from '../../components/facts/ProjectFields'
import { SkillsFields } from '../../components/facts/SkillsFields'
import { explain, useLeaving } from '../../components/form/DraftForm'
import { Doubts, Problems, Within } from '../../components/form/Field'
import { AddButton, MoveButtons, RemoveButton, RowItem, useRows } from '../../components/form/Rows'
import { OUTLINED, PROBLEM, SHEET } from '../../components/office/paper'
import { StepTitle } from '../../components/office/StepTitle'
import { Press } from '../../components/Press'
import { Stamp } from '../../components/Stamp'
import type { Row } from '../../facts'
import { stillNow } from '../../motion'
import { blank, type Entry, entry, imported, type ResumeDraft, toBody } from './draft'
import { LAST_FORM, LEAVING, REVIEW } from './lines'
import { Office } from './Office'
import styles from './Office.module.css'
import { PAUSES } from './pauses'

const STEPS: { part: keyof ResumeDraft; title: string; about: string }[] = [
  { part: 'profile', title: 'Profile', about: 'Who you are: the top of your resume.' },
  { part: 'experiences', title: 'Experience', about: 'Your jobs, the latest first.' },
  { part: 'projects', title: 'Projects', about: 'Not needed if you have a job.' },
  { part: 'education', title: 'Education', about: 'You can add it later.' },
  {
    part: 'skills',
    title: 'Skills',
    about: 'The languages you speak go here too. You can add them later.',
  },
  { part: 'certifications', title: 'Certifications', about: 'You can add them later.' },
]

/** How each stamp fell, a step each: by hand, never twice the same. */
const TURNS = [-5, -7, -4, -6, -3, -5]

/** The sheets of a step are being filled in, stamped, or stored for good. */
type Stage = 'editing' | 'stamping' | 'saved'

/**
 * The first resume of the user, a part at a time. Nothing is stored until the
 * last step, which stores it whole. Each step is stamped before the next, and
 * a length of duct is laid for it.
 */
export function Review({
  start,
  onSaved,
}: {
  /** What a model read; null to start from nothing. */
  start: FactsDraft | null
  /** It is stored, and there is nothing left to do here. */
  onSaved: () => void
}) {
  const [first] = useState(() => (start ? imported(start.facts) : blank()))
  const [doubts] = useState(
    () => new Map(start?.doubts.map(({ text, message }) => [text, message])),
  )
  const [draft, setDraft] = useState(first)
  const [step, setStep] = useState(0)
  const [stage, setStage] = useState<Stage>('editing')
  const [nothingDone, setNothingDone] = useState(false)
  const { mutate, reset, isPending, error } = useSaveFacts(postFirstFacts)
  const bar = useId()
  const timer = useRef<number>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  const { part, title, about } = STEPS[step]!
  const problems = error instanceof ApiError ? error.problems : []
  // What a model read took a while, and may have been paid for: leaving loses it, changed or not.
  const unsaved =
    stage !== 'saved' &&
    (start !== null || JSON.stringify(toBody(draft)) !== JSON.stringify(toBody(first)))
  const leaving = useLeaving(unsaved)
  const read = useModel('import').data?.local ? LEAVING.readHere : LEAVING.read
  const busy = stage !== 'editing' || isPending

  function change(parts: Partial<ResumeDraft>) {
    setDraft((before) => ({ ...before, ...parts }))
    setNothingDone(false)
    // As in DraftForm: an error is about what was sent, and this is no longer it.
    if (!isPending) reset()
  }

  function later(ms: number, then: () => void) {
    timer.current = window.setTimeout(then, ms)
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    if (busy) return
    // The API asks for it too, but only at the end.
    if (part === 'projects' && draft.experiences.length + draft.projects.length === 0) {
      setNothingDone(true)
    } else if (step < STEPS.length - 1) {
      setStage('stamping')
      later(stillNow() ? PAUSES.stillStamp : PAUSES.stamp, () => {
        setStep(step + 1)
        setStage('editing')
      })
    } else {
      mutate(toBody(draft), {
        onSuccess: () => {
          setStage('saved')
          later(PAUSES.saved, onSaved)
        },
      })
    }
  }

  // Not a field of the whole form: every one is next to its field.
  const fields = problems.every(({ field }) => field !== '') ? problems.length : 0
  let says = step === STEPS.length - 1 ? `${LAST_FORM} ${ADVICE[part]}` : ADVICE[part]
  if (nothingDone) says = REVIEW.nothingDone
  if (error) says = REVIEW.notSaved(fields)
  if (isPending) says = REVIEW.saving
  if (stage === 'saved') says = REVIEW.saved
  if (leaving) says = LEAVING.forms

  const stamped = stage !== 'editing'
  const jolt = stamped ? `${styles.jolt}` : ''
  const head = (
    <>
      <StepTitle key={part}>{title}</StepTitle>
      <p className="mt-[5px] text-[#3c3f34]">{about}</p>
    </>
  )
  const end = (
    <>
      {nothingDone && (
        <p role="alert" className={`${PROBLEM} mt-0 mb-[18px]`}>
          Add a job or a project: a resume needs something you did.
        </p>
      )}
      {error && (
        <div className="mb-[18px] flex flex-wrap items-baseline gap-x-[18px] gap-y-1.5">
          <p role="alert" className={`${PROBLEM} mt-0`}>
            Not saved. {explain(error)}
          </p>
          {STEPS.map(({ part, title }, index) => {
            const wrong = problems.filter(({ field }) => field.startsWith(`${part}.`)).length
            return (
              wrong > 0 && (
                <button
                  key={part}
                  type="button"
                  onClick={() => setStep(index)}
                  className="py-1 font-bold text-[#6f2a3d] underline underline-offset-[3px]"
                >
                  {title} ({wrong})
                </button>
              )
            )
          })}
        </div>
      )}
      <div className="flex items-end gap-4">
        {step > 0 && (
          <button
            type="button"
            disabled={busy}
            onClick={() => setStep(step - 1)}
            className={`${OUTLINED} min-h-10 px-[18px] pb-0.5`}
          >
            Back
          </button>
        )}
        <Press type="submit" disabled={busy} className="min-w-[124px]">
          {step < STEPS.length - 1 ? 'Next' : isPending ? 'Saving' : 'Save my resume'}
        </Press>
        <StampBox stamped={stamped} turn={TURNS[step]!} />
      </div>
    </>
  )

  return (
    <Office
      says={says}
      evaluator={stage === 'saved' ? 'File received.' : 'File incomplete.'}
      bar={{ says: `Step ${step + 1} of ${STEPS.length}`, id: bar }}
      laid={{ count: step + (stamped ? 1 : 0), fresh: stamped }}
      leaving={leaving && { about: start ? read : LEAVING.byHand, ...leaving }}
    >
      <form onSubmit={submit} aria-describedby={bar}>
        {step > 0 && <OnRecord>{STEPS[step - 1]!.title}</OnRecord>}
        <Problems value={problems}>
          <Doubts value={doubts}>
            <Part
              key={part}
              part={part}
              draft={draft}
              onChange={change}
              head={head}
              end={end}
              jolt={jolt}
            />
          </Doubts>
        </Problems>
      </form>
    </Office>
  )
}

/** The step before, under this one: it was stamped. */
const OnRecord = ({ children }: { children: string }) => (
  <div
    data-testid="on-record"
    aria-hidden="true"
    className="paper relative mr-2.5 -mb-0.5 -ml-[7px] h-[50px] origin-bottom-left -rotate-[0.5deg] overflow-hidden bg-[#b4b59c] px-6 pt-[13px] text-sheet-ink"
  >
    {children}
    <Stamp
      name="record"
      className="absolute top-0.5 right-[22px] w-[152px] -rotate-2 bg-[#68460f]"
    />
  </div>
)

/** Where the applicant stamps a step: it is only seen. */
const StampBox = ({ stamped, turn }: { stamped: boolean; turn: number }) => (
  <div
    data-testid="stamp-box"
    aria-hidden="true"
    className="relative ml-auto h-20 w-[206px] shrink-0 border-2 border-dashed border-[#6d7060] px-[9px] py-[5px] text-xs text-[#44473b]"
  >
    {stamped ? (
      <Stamp
        name="record"
        className={`absolute top-1.5 -left-0.5 w-[212px] bg-[#68460f] ${styles.fall}`}
        style={{ transform: `rotate(${turn}deg)` }}
      />
    ) : (
      "Applicant's stamp"
    )}
  </div>
)

type PartProps = {
  part: keyof ResumeDraft
  draft: ResumeDraft
  onChange: (parts: Partial<ResumeDraft>) => void
  /** The title of the step and what it is about. */
  head: React.ReactNode
  /** What goes on the last sheet: what is wrong, and the way on. */
  end: React.ReactNode
  /** How the sheets move when they are stamped. */
  jolt: string
}

/** The sheets of a step: its title, its fields or its items, and its end. */
function Part({ part, draft, onChange, head, end, jolt }: PartProps) {
  const sheets = { head, end, jolt }
  switch (part) {
    case 'profile':
      return (
        <Fields {...sheets}>
          <Within path="profile">
            <ProfileFields
              draft={draft.profile}
              onChange={(fields) => onChange({ profile: { ...draft.profile, ...fields } })}
            />
          </Within>
        </Fields>
      )
    case 'experiences':
      return (
        <Entries
          {...sheets}
          path="experiences"
          item="job"
          rows={draft.experiences}
          blank={experienceDraft(null)}
          onChange={(experiences) => onChange({ experiences })}
          Fields={ExperienceFields}
        />
      )
    case 'projects':
      return (
        <Entries
          {...sheets}
          path="projects"
          item="project"
          rows={draft.projects}
          blank={projectDraft(null)}
          onChange={(projects) => onChange({ projects })}
          Fields={ProjectFields}
        />
      )
    case 'education':
      return (
        <Entries
          {...sheets}
          path="education"
          item="degree"
          rows={draft.education}
          blank={educationDraft(null)}
          onChange={(education) => onChange({ education })}
          Fields={EducationFields}
        />
      )
    case 'skills':
      return (
        <Fields {...sheets}>
          <SkillsFields
            draft={draft.skills}
            onChange={(fields) => onChange({ skills: { ...draft.skills, ...fields } })}
          />
        </Fields>
      )
    case 'certifications':
      return (
        <Entries
          {...sheets}
          path="certifications"
          item="certification"
          rows={draft.certifications}
          blank={certificationDraft(null)}
          onChange={(certifications) => onChange({ certifications })}
          Fields={CertificationFields}
        />
      )
  }
}

type SheetsProps = Pick<PartProps, 'head' | 'end' | 'jolt'>

/** A step that is one form: on the sheet of its title. */
const Fields = ({ head, end, jolt, children }: SheetsProps & { children: React.ReactNode }) => (
  <>
    <section className={`${SHEET} ${jolt}`}>
      {head}
      <div className="mt-[18px] space-y-4">{children}</div>
    </section>
    <End>{end}</End>
  </>
)

/** The last sheet of a step. */
const End = ({ children }: { children: React.ReactNode }) => (
  <section aria-label="End of this step" className={`${SHEET} mt-[15px] pt-[18px] pb-5`}>
    {children}
  </section>
)

type EntriesProps<Draft> = SheetsProps & {
  /** Its name in the API, where its errors come from. */
  path: string
  /** What one of them is called: 'job'. */
  item: string
  rows: Row<Entry<Draft>>[]
  blank: Draft
  onChange: (rows: Row<Entry<Draft>>[]) => void
  Fields: (props: { draft: Draft; onChange: (fields: Partial<Draft>) => void }) => React.ReactNode
}

/** The items of a part, a sheet each, all open, with what helps to review each one. */
function Entries<Draft>({
  head,
  end,
  jolt,
  path,
  item,
  rows,
  blank,
  onChange,
  Fields,
}: EntriesProps<Draft>) {
  const list = useRows(rows, onChange)
  const id = useId()
  const add = <AddButton item={item} onAdd={() => list.add(entry(blank))} />
  return (
    <>
      <section className={`${SHEET} ${jolt}`}>
        {head}
        {rows.length === 0 && <div className="mt-1.5">{add}</div>}
      </section>
      <ol>
        {rows.map(({ key, draft, dates, questions }, index) => {
          const name = sentence(`${item} ${index + 1}`)
          return (
            <RowItem
              key={key}
              caret={list.caretOf(rows[index]!)}
              className={`${SHEET} mt-[15px] ${jolt}`}
            >
              <div role="group" aria-labelledby={`${id}-${key}`}>
                <div className="flex items-center justify-between gap-3">
                  <h3 id={`${id}-${key}`} className="text-[27px]">
                    {name}
                  </h3>
                  <div className="flex">
                    <MoveButtons
                      name={`${item} ${index + 1}`}
                      index={index}
                      count={rows.length}
                      onMove={(to) => list.move(index, to)}
                    />
                    <RemoveButton
                      name={`${item} ${index + 1}`}
                      onRemove={() => list.remove(index)}
                    />
                  </div>
                </div>
                {dates && <p className="mt-1.5">Dates as written: {dates}</p>}
                <Within path={`${path}.${index}`}>
                  <div className="mt-[18px] space-y-4">
                    <Fields
                      draft={draft}
                      onChange={(fields) => list.change(index, { draft: { ...draft, ...fields } })}
                    />
                  </div>
                </Within>
                {questions.length > 0 && (
                  <div className="mt-5 border-t-2 border-dashed border-[#55584a] bg-[#b4b59c] px-4 pt-3 pb-3.5">
                    <p className="font-bold">To make it stronger, say it in a bullet:</p>
                    <ul className="mt-1.5 flex list-[square] flex-col gap-[5px] pl-[18px]">
                      {questions.map((question) => (
                        <li key={question}>{question}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </RowItem>
          )
        })}
      </ol>
      <End>
        {rows.length > 0 && <div className="mb-[18px] [&>button]:mt-0">{add}</div>}
        {end}
      </End>
    </>
  )
}
