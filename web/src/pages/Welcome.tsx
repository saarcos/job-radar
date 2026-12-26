import { useId, useState } from 'react'
import { Navigate, useLocation, useNavigate } from 'react-router'

import type { FactsDraft } from '../api/client'
import { useDraftFacts, useFacts, useModel, useProfiles, useRuns, useSync } from '../api/queries'
import { useLeaving } from '../components/form/DraftForm'
import { MissingKey } from '../components/MissingKey'
import { KEY, NOTICE, SHEET } from '../components/office/paper'
import { StepTitle } from '../components/office/StepTitle'
import { isNeutral } from '../components/search/SearchFields'
import { formAt, isEmpty } from '../facts'
import { FromPdf } from './welcome/FromPdf'
import { FromText } from './welcome/FromText'
import { type Failure, failureOf, LEAVING, LINES, tooShort, wordsIn } from './welcome/lines'
import { Office } from './welcome/Office'
import styles from './welcome/Office.module.css'
import { Review } from './welcome/Review'
import { Search } from './welcome/Search'

type Step =
  | { name: 'start' | 'search' }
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
  const [step, setStep] = useState<Step>({ name: 'start' })

  // As the same form, so that leaving what was just stored does not ask.
  const leave = () => navigate('/', { state: { form } })
  // Not to who said it before: it would add another profile.
  const afterResume = () => (profiles?.every(isNeutral) ? setStep({ name: 'search' }) : leave())

  if (step.name === 'review') return <Review start={step.start} onSaved={afterResume} />
  if (step.name === 'search') return <Search />
  // As after saving and going back: there is one already, and it is changed there.
  if (facts && !isEmpty(facts)) return <Navigate to="/resume" replace />

  return (
    <Start
      onReview={(start) => {
        // The first time only, so that the search finds postings to count. From
        // then on, the user checks the sources in Postings.
        if (runs?.length === 0) sync.mutate()
        setStep({ name: 'review', start })
      }}
    />
  )
}

/** A way of starting that the user is looking at: the terminal has a view on it. */
type Looking = 'model' | 'hand' | null

/** How the resume is started: from a PDF, from what they write, or by hand. */
function Start({ onReview }: { onReview: (start: FactsDraft | null) => void }) {
  const { data: model } = useModel('import')
  const asking = useDraftFacts()
  const [step, setStep] = useState<'choose' | 'pdf' | 'text'>('choose')
  const [looking, setLooking] = useState<Looking>(null)
  // Here, so that looking at the other ways does not lose it.
  const [text, setText] = useState('')
  // How many words it had when it was not sent for being too short.
  const [short, setShort] = useState<number | null>(null)
  const ids = { alarm: useId(), problem: useId() }
  // A model that is reading may be paid for, whatever happens to what it reads.
  const leaving = useLeaving(text.trim() !== '' || asking.isPending)

  // What was said about the last attempt does not hold for the next one.
  const forget = () => {
    asking.reset()
    setShort(null)
  }
  const go = (name: 'choose' | 'pdf' | 'text') => {
    forget()
    setLooking(null)
    setStep(name)
  }
  const ask = (draft: () => Promise<FactsDraft>) => {
    setShort(null)
    asking.mutate(draft, { onSuccess: onReview })
  }

  const noKey = model?.ready === false
  const line =
    step === 'pdf'
      ? LINES.pdf
      : step === 'text'
        ? LINES.text
        : noKey
          ? LINES.noKey
          : looking
            ? LINES[looking]
            : LINES.greeting
  const failure: Failure | null =
    short !== null ? tooShort(short) : asking.error ? failureOf(asking.error, line) : null
  let says = failure?.says ?? line
  if (asking.isPending) says = step === 'pdf' ? LINES.reading : LINES.writing
  if (leaving) says = LEAVING.words

  return (
    <Office
      says={says}
      alarm={failure?.alarm}
      alarmId={ids.alarm}
      evaluator={failure?.scan ? 'File has no text.' : 'No file received.'}
      telegram={failure?.scan}
      exit={
        step === 'choose' ? 'Nothing is lost. It is under Resume whenever you want it.' : undefined
      }
      leaving={
        leaving && {
          about: !asking.isPending
            ? LEAVING.wrote(wordsIn(text))
            : model?.local
              ? LEAVING.readingHere
              : LEAVING.reading,
          ...leaving,
        }
      }
    >
      {step === 'choose' && (
        <Ways
          noKey={noKey}
          onLook={(way) => setLooking(way)}
          onChoose={go}
          onByHand={() => onReview(null)}
        />
      )}
      {step === 'pdf' && (
        <FromPdf
          pending={asking.isPending}
          failure={failure}
          ids={ids}
          onAsk={ask}
          onChoose={forget}
          onBack={() => go('choose')}
        />
      )}
      {step === 'text' && (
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
  )
}

type WaysProps = {
  noKey: boolean
  onLook: (way: 'model' | 'hand') => void
  onChoose: (way: 'pdf' | 'text') => void
  onByHand: () => void
}

function Ways({ noKey, onLook, onChoose, onByHand }: WaysProps) {
  const { data: model } = useModel('import')
  const { data: adapting } = useModel('resume')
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
            There is no key for the model yet. Without it, you can only fill in your resume by hand
            {adapting?.ready ? '.' : ', and it cannot be adapted to a posting.'}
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
  /** Switched off, for want of a key: it only says so. */
  off: boolean
  /** Looked at, with the mouse or the keyboard. */
  onLook: () => void
  onClick: () => void
}

const Way = ({ name, about, plate, off, onLook, onClick }: WayProps) => (
  <div
    onMouseEnter={off ? undefined : onLook}
    onFocus={off ? undefined : onLook}
    className={`grid grid-cols-[240px_minmax(0,1fr)] items-center gap-x-[18px] ${off ? 'mt-3.5' : 'mt-5'}`}
  >
    <button
      type="button"
      disabled={off}
      onClick={onClick}
      className={`${KEY} min-h-[52px] px-2 pb-[3px]`}
    >
      {name}
    </button>
    {off ? (
      <p className="font-bold text-[#3c3f34]">Switched off: it needs the key.</p>
    ) : (
      <>
        <p className="text-[#3c3f34]">{about}</p>
        <p className={styles.plate}>
          {plate.map((what) => (
            <span key={what}>{what}</span>
          ))}
        </p>
      </>
    )}
  </div>
)
