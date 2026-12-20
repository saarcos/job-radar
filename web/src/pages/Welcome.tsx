import { useState } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router'

import type { FactsDraft } from '../api/client'
import { useFacts, useModel, useProfiles, useRuns, useSync } from '../api/queries'
import { LeaveQuestion } from '../components/form/DraftForm'
import { Header } from '../components/Header'
import { MissingKey } from '../components/MissingKey'
import { isNeutral } from '../components/search/SearchFields'
import { formAt, isEmpty } from '../facts'
import { FromPdf } from './welcome/FromPdf'
import { FromText } from './welcome/FromText'
import { Review } from './welcome/Review'
import { Search } from './welcome/Search'
import { StepTitle } from './welcome/StepTitle'

type Step =
  | { name: 'choose' | 'pdf' | 'text' | 'search' }
  /** With what a model read; null to write it by hand. */
  | { name: 'review'; start: FactsDraft | null }

/**
 * Where a user without a resume starts: how to write the first one, its review
 * and, with it stored, what they are looking for.
 */
export function Welcome() {
  const { data: facts } = useFacts()
  const { data: profiles } = useProfiles()
  const { data: runs } = useRuns()
  const sync = useSync()
  const navigate = useNavigate()
  const form = formAt(useLocation())
  const [step, setStep] = useState<Step>({ name: 'choose' })
  // Here, so that looking at the other ways does not lose it.
  const [text, setText] = useState('')

  // As the same form, so that leaving what was just stored does not ask.
  const leave = () => navigate('/', { state: { form } })
  // Not to who said it before: it would add another profile.
  const afterResume = () => (profiles?.every(isNeutral) ? setStep({ name: 'search' }) : leave())

  if (step.name === 'review') return <Review start={step.start} onSaved={afterResume} />
  // As after saving and going back: there is one already, and it is changed there.
  if (step.name !== 'search' && facts && !isEmpty(facts)) return <Navigate to="/resume" replace />

  const back = () => setStep({ name: 'choose' })
  const review = (start: FactsDraft | null) => {
    // The first time only, so that the search finds postings to count. From
    // then on, the user checks the sources in Postings.
    if (runs?.length === 0) sync.mutate()
    setStep({ name: 'review', start })
  }
  return (
    <div className="flex h-dvh flex-col">
      <Header page="Resume" />
      <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6 [--scroll-pad:--spacing(6)] md:px-10">
        <div className="max-w-3xl">
          {step.name === 'choose' && (
            <>
              <Ways onChoose={(name) => setStep({ name })} onByHand={() => review(null)} />
              <LeaveQuestion unsaved={text.trim() !== ''} />
            </>
          )}
          {step.name === 'pdf' && <FromPdf onDraft={review} onBack={back} />}
          {step.name === 'text' && (
            <FromText text={text} onChange={setText} onDraft={review} onBack={back} />
          )}
          {step.name === 'search' && <Search onSaved={leave} />}
        </div>
      </main>
    </div>
  )
}

function Ways({
  onChoose,
  onByHand,
}: {
  onChoose: (way: 'pdf' | 'text') => void
  onByHand: () => void
}) {
  const { data: model } = useModel()
  const noKey = model?.ready === false
  return (
    <div className="space-y-5">
      <StepTitle>Start with your resume</StepTitle>
      <p>
        Job Radar adapts it to each posting, and only with what you did. You write it once, and
        can change it whenever you want.
      </p>
      {noKey && (
        <p className="rounded bg-pane px-4 py-3">
          There is no key for the model yet. Without it, you can only fill in your resume by
          hand, and it cannot be adapted to a posting. <MissingKey model={model} />
        </p>
      )}
      <Way
        name="Import a PDF"
        about="You have one already: a model reads it, and you review it."
        disabled={noKey}
        onClick={() => onChoose('pdf')}
      />
      <Way
        name="Tell it in your own words"
        about="Write in a hurry what you have done: a model words it, and you review it."
        disabled={noKey}
        onClick={() => onChoose('text')}
      />
      <Way
        name="Fill it in by hand"
        about="Step by step, with no model."
        disabled={false}
        onClick={onByHand}
      />
      <Link to="/" className="inline-block text-scope underline">
        Skip for now
      </Link>
    </div>
  )
}

type WayProps = { name: string; about: string; disabled: boolean; onClick: () => void }

const Way = ({ name, about, disabled, onClick }: WayProps) => (
  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="w-60 rounded bg-scope px-4 py-2 font-medium text-white hover:bg-scope-light disabled:opacity-60"
    >
      {name}
    </button>
    <p className="text-muted">{about}</p>
  </div>
)
