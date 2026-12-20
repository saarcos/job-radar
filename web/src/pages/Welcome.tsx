import { useId, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'

import type { FactsDraft } from '../api/client'
import { useDraftFacts, useFacts, useModel, useProfiles, useRuns, useSync } from '../api/queries'
import { LeaveQuestion } from '../components/form/DraftForm'
import { Header } from '../components/Header'
import { MissingKey } from '../components/MissingKey'
import { isNeutral } from '../components/search/SearchFields'
import { formAt, isEmpty } from '../facts'
import { FromPdf } from './welcome/FromPdf'
import { FromText } from './welcome/FromText'
import { type Failure, failureOf, LINES, tooShort } from './welcome/lines'
import { Office } from './welcome/Office'
import styles from './welcome/Office.module.css'
import { Review } from './welcome/Review'
import { Search } from './welcome/Search'
import { KEY, NOTICE, SHEET } from './welcome/sheet'
import { StepTitle } from './welcome/StepTitle'

type Step =
  | { name: 'choose' | 'pdf' | 'text' | 'search' }
  /** With what a model read; null to write it by hand. */
  | { name: 'review'; start: FactsDraft | null }

/** A way of starting that the user is looking at: the terminal has a view on it. */
type Looking = 'model' | 'hand' | null

/**
 * Where a user without a resume starts: how to write the first one, its review
 * and, with it stored, what they are looking for.
 */
export function Welcome() {
  const { data: facts } = useFacts()
  const { data: profiles } = useProfiles()
  const { data: model } = useModel()
  const { data: runs } = useRuns()
  const sync = useSync()
  const asking = useDraftFacts()
  const navigate = useNavigate()
  const form = formAt(useLocation())
  const [step, setStep] = useState<Step>({ name: 'choose' })
  const [looking, setLooking] = useState<Looking>(null)
  // Here, so that looking at the other ways does not lose it.
  const [text, setText] = useState('')
  // How many words it had when it was not sent for being too short.
  const [short, setShort] = useState<number | null>(null)
  const ids = { alarm: useId(), problem: useId() }

  // As the same form, so that leaving what was just stored does not ask.
  const leave = () => navigate('/', { state: { form } })
  // Not to who said it before: it would add another profile.
  const afterResume = () => (profiles?.every(isNeutral) ? setStep({ name: 'search' }) : leave())

  if (step.name === 'review') return <Review start={step.start} onSaved={afterResume} />
  // Still as it was: the office reaches it in the next step of the redesign.
  if (step.name === 'search') {
    return (
      <div className="flex h-dvh flex-col">
        <Header page="Resume" />
        <main className="min-h-0 flex-1 overflow-y-auto px-5 py-6 [--scroll-pad:--spacing(6)] md:px-10">
          <div className="max-w-3xl">
            <Search onSaved={leave} />
          </div>
        </main>
      </div>
    )
  }
  // As after saving and going back: there is one already, and it is changed there.
  if (facts && !isEmpty(facts)) return <Navigate to="/resume" replace />

  // What was said about the last attempt does not hold for the next one.
  const forget = () => {
    asking.reset()
    setShort(null)
  }
  const go = (name: 'choose' | 'pdf' | 'text') => {
    forget()
    setLooking(null)
    setStep({ name })
  }
  const review = (start: FactsDraft | null) => {
    // The first time only, so that the search finds postings to count. From
    // then on, the user checks the sources in Postings.
    if (runs?.length === 0) sync.mutate()
    setStep({ name: 'review', start })
  }
  const ask = (draft: () => Promise<FactsDraft>) => {
    setShort(null)
    asking.mutate(draft, { onSuccess: review })
  }

  const noKey = model?.ready === false
  const line =
    step.name === 'pdf'
      ? LINES.pdf
      : step.name === 'text'
        ? LINES.text
        : noKey
          ? LINES.noKey
          : looking
            ? LINES[looking]
            : LINES.greeting
  const failure: Failure | null =
    short !== null ? tooShort(short) : asking.error ? failureOf(asking.error, line) : null
  const says = asking.isPending
    ? step.name === 'pdf'
      ? LINES.reading
      : LINES.writing
    : (failure?.says ?? line)

  return (
    <div data-theme="relay" className="flex h-dvh flex-col">
      <Header page="Resume" />
      <Office
        says={says}
        alarm={failure?.alarm}
        alarmId={ids.alarm}
        received={failure?.scan ? 'File has no text.' : 'No file received.'}
        telegram={failure?.scan}
        exit={step.name === 'choose'}
      >
        {step.name === 'choose' && (
          <>
            <Ways
              noKey={noKey}
              onLook={(way) => setLooking(way)}
              onChoose={go}
              onByHand={() => review(null)}
            />
            <LeaveQuestion unsaved={text.trim() !== ''} />
          </>
        )}
        {step.name === 'pdf' && (
          <FromPdf
            pending={asking.isPending}
            failure={failure}
            ids={ids}
            onAsk={ask}
            onChoose={forget}
            onBack={() => go('choose')}
          />
        )}
        {step.name === 'text' && (
          <FromText
            text={text}
            onChange={(written) => {
              setText(written)
              forget()
            }}
            pending={asking.isPending}
            failure={failure}
            short={short !== null}
            ids={ids}
            onAsk={ask}
            onShort={setShort}
            onBack={() => go('choose')}
          />
        )}
      </Office>
    </div>
  )
}

type WaysProps = {
  noKey: boolean
  onLook: (way: 'model' | 'hand') => void
  onChoose: (way: 'pdf' | 'text') => void
  onByHand: () => void
}

function Ways({ noKey, onLook, onChoose, onByHand }: WaysProps) {
  const { data: model } = useModel()
  return (
    <section className={SHEET}>
      <StepTitle>Start with your resume</StepTitle>
      <p className="mt-2.5 max-w-[62ch] text-[15px]">
        Job Radar adapts it to each posting, and only with what you did. You write it once, and can
        change it whenever you want.
      </p>
      {noKey && model && (
        <div className={NOTICE}>
          <p>
            There is no key for the model yet. Without it, you can only fill in your resume by hand,
            and it cannot be adapted to a posting.
          </p>
          <p className="mt-2">
            <MissingKey model={model} />
          </p>
        </div>
      )}
      <Way
        name="Import a PDF"
        about="You have one already: a model reads it, and you review it."
        plate={['Input: 1 PDF, 5 MB', 'Run time: under 1 min', 'Fools: 1 machine, by being one']}
        off={noKey}
        onLook={() => onLook('model')}
        onClick={() => onChoose('pdf')}
      />
      <Way
        name="Tell it in your own words"
        about="Write in a hurry what you have done: a model words it, and you review it."
        plate={['Input: 30 words', 'Run time: under 1 min', 'Output: what machines like to hear']}
        off={noKey}
        onLook={() => onLook('model')}
        onClick={() => onChoose('text')}
      />
      <Way
        name="Fill it in by hand"
        about="Step by step, with no model."
        plate={['Input: 6 forms', 'Run time: yours', 'Your machines: 0. Theirs: 1']}
        off={false}
        onLook={() => onLook('hand')}
        onClick={onByHand}
      />
    </section>
  )
}

type WayProps = {
  name: string
  about: string
  /** What it takes, as a machine would put it. */
  plate: string[]
  /** Switched off, for want of a key. */
  off: boolean
  /** Looked at, with the mouse or the keyboard. */
  onLook: () => void
  onClick: () => void
}

const Way = ({ name, about, plate, off, onLook, onClick }: WayProps) => (
  <div
    onMouseEnter={off ? undefined : onLook}
    onFocus={off ? undefined : onLook}
    className="mt-5 grid grid-cols-[240px_minmax(0,1fr)] items-center gap-x-[18px]"
  >
    <button
      type="button"
      disabled={off}
      onClick={onClick}
      className={`${KEY} min-h-[52px] px-2 pb-[3px]`}
    >
      {name}
    </button>
    <p className="text-[#3c3f34]">
      {about}
      {off && <b className="block">Switched off: it needs the key.</b>}
    </p>
    <p className={off ? `${styles.plate} ${styles.off}` : styles.plate}>
      {plate.map((what) => (
        <span key={what}>{what}</span>
      ))}
    </p>
  </div>
)
