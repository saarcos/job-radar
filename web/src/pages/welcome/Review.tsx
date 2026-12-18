import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'

import { ApiError, type FactsDraft, postFirstFacts, sentence } from '../../api/client'
import { useSaveFacts } from '../../api/queries'
import { certificationDraft, CertificationFields } from '../../components/facts/CertificationFields'
import { educationDraft, EducationFields } from '../../components/facts/EducationFields'
import { experienceDraft, ExperienceFields } from '../../components/facts/ExperienceFields'
import { ProfileFields } from '../../components/facts/ProfileFields'
import { projectDraft, ProjectFields } from '../../components/facts/ProjectFields'
import { SkillsFields } from '../../components/facts/SkillsFields'
import { explain, LeaveQuestion } from '../../components/form/DraftForm'
import { Doubts, Problems, Within } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { Header } from '../../components/Header'
import { formAt, type Row } from '../../facts'
import { blank, type Entry, entry, imported, type ResumeDraft, toBody } from './draft'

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

/**
 * The first resume of the user, a part at a time. Nothing is stored until the
 * last step, which stores it whole.
 */
export function Review({
  start,
}: {
  /** What a model read; null to start from nothing. */
  start: FactsDraft | null
}) {
  const [first] = useState(() => (start ? imported(start.facts) : blank()))
  const [doubts] = useState(
    () => new Map(start?.doubts.map(({ text, message }) => [text, message])),
  )
  const [draft, setDraft] = useState(first)
  const [step, setStep] = useState(0)
  const [nothingDone, setNothingDone] = useState(false)
  const { mutate, reset, isPending, error } = useSaveFacts(postFirstFacts)
  const navigate = useNavigate()
  const form = formAt(useLocation())

  const heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => heading.current?.focus(), [step])

  const { part, title, about } = STEPS[step]!
  const problems = error instanceof ApiError ? error.problems : []
  // What a model read was paid for: leaving loses it, changed or not.
  const unsaved =
    start !== null || JSON.stringify(toBody(draft)) !== JSON.stringify(toBody(first))

  function change(parts: Partial<ResumeDraft>) {
    setDraft((before) => ({ ...before, ...parts }))
    setNothingDone(false)
    // As in DraftForm: an error is about what was sent, and this is no longer it.
    if (!isPending) reset()
  }

  function submit(event: React.FormEvent) {
    event.preventDefault()
    // The API asks for it too, but only at the end.
    if (part === 'projects' && draft.experiences.length + draft.projects.length === 0) {
      setNothingDone(true)
    } else if (step < STEPS.length - 1) {
      setStep(step + 1)
    } else {
      // As the same form, so that leaving it does not ask.
      mutate(toBody(draft), { onSuccess: () => navigate('/', { state: { form } }) })
    }
  }

  return (
    <div className="flex h-dvh flex-col">
      <Header page="Resume" />
      <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6 md:px-10">
        <form onSubmit={submit} className="max-w-3xl space-y-5">
          <div>
            <p className="text-sm text-muted">
              Step {step + 1} of {STEPS.length}
            </p>
            <h2 ref={heading} tabIndex={-1} className="text-2xl font-semibold outline-none">
              {title}
            </h2>
            <p className="text-muted">{about}</p>
          </div>
          <Problems value={problems}>
            <Doubts value={doubts}>
              <div key={part} className="space-y-5">
                <Part part={part} draft={draft} onChange={change} />
              </div>
            </Doubts>
          </Problems>
          {nothingDone && (
            <p role="alert" className="text-danger">
              Add a job or a project: a resume needs something you did.
            </p>
          )}
          {error && (
            <div className="flex flex-wrap items-center gap-3">
              <p role="alert" className="text-danger">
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
                      className="text-danger underline"
                    >
                      {title} ({wrong})
                    </button>
                  )
                )
              })}
            </div>
          )}
          <div className="flex gap-3">
            {step > 0 && (
              <button
                type="button"
                onClick={() => setStep(step - 1)}
                className="rounded border border-muted/50 px-5 py-2 font-medium hover:bg-pane"
              >
                Back
              </button>
            )}
            <button
              type="submit"
              disabled={isPending}
              className="rounded bg-scope px-5 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
            >
              {step < STEPS.length - 1 ? 'Next' : isPending ? 'Saving' : 'Save my resume'}
            </button>
          </div>
        </form>
      </main>
      <LeaveQuestion unsaved={unsaved} />
    </div>
  )
}

type PartProps = {
  part: keyof ResumeDraft
  draft: ResumeDraft
  onChange: (parts: Partial<ResumeDraft>) => void
}

function Part({ part, draft, onChange }: PartProps) {
  switch (part) {
    case 'profile':
      return (
        <Within path="profile">
          <ProfileFields
            draft={draft.profile}
            onChange={(fields) => onChange({ profile: { ...draft.profile, ...fields } })}
          />
        </Within>
      )
    case 'experiences':
      return (
        <Entries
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
        <SkillsFields
          draft={draft.skills}
          onChange={(fields) => onChange({ skills: { ...draft.skills, ...fields } })}
        />
      )
    case 'certifications':
      return (
        <Entries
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

type EntriesProps<Draft> = {
  /** Its name in the API, where its errors come from. */
  path: string
  /** What one of them is called: 'job'. */
  item: string
  rows: Row<Entry<Draft>>[]
  blank: Draft
  onChange: (rows: Row<Entry<Draft>>[]) => void
  Fields: (props: {
    draft: Draft
    onChange: (fields: Partial<Draft>) => void
  }) => React.ReactNode
}

/** The items of a part, all open, with what helps to review each one. */
function Entries<Draft>({ path, item, rows, blank, onChange, Fields }: EntriesProps<Draft>) {
  return (
    <Rows item={item} rows={rows} blank={entry(blank)} onChange={onChange}>
      {({ draft, dates, questions }, index, change) => (
        <fieldset className="space-y-5 border-t border-hover pt-4">
          <legend className="pr-3 font-semibold">{sentence(`${item} ${index + 1}`)}</legend>
          {dates && <p className="text-sm text-muted">Dates as written: {dates}</p>}
          <Within path={`${path}.${index}`}>
            <Fields
              draft={draft}
              onChange={(fields) => change({ draft: { ...draft, ...fields } })}
            />
          </Within>
          {questions.length > 0 && (
            <div className="text-sm">
              <p className="font-medium">To make it stronger, say it in a bullet:</p>
              <ul className="list-disc pl-5 text-muted">
                {questions.map((question) => (
                  <li key={question}>{question}</li>
                ))}
              </ul>
            </div>
          )}
        </fieldset>
      )}
    </Rows>
  )
}
