import { useEffect, useId, useRef } from 'react'
import { Link } from 'react-router'

import duct from '../../components/Duct.module.css'
import { EvaluatorWindow } from '../../components/Evaluator'
import { Header } from '../../components/Header'
import styles from './Office.module.css'
import { KEY, OUTLINED } from './sheet'

type Props = {
  /** What the terminal says. A new line is typed again, word by word. */
  says: string
  /** An error in red above it, announced as one. */
  alarm?: string
  /** Its id, so that the field it is about is described by it. */
  alarmId?: string
  /** What the evaluator says, under its glass. */
  evaluator: string
  /** Whether it sends a telegram: only about a scan. */
  telegram?: boolean
  /** What the way out on the wall says; without it, there is none. */
  exit?: string
  /** Where the user is, on a bar above the sheets, which then start below it. */
  bar?: { says: string; id: string }
  /** How many lengths of duct are laid, of 7, and whether the last one was just laid. */
  laid?: { count: number; fresh: boolean }
  /** What leaving would lose, while it is asked. */
  leaving?: Leaving | null
  /** The sheets on the desk. */
  children: React.ReactNode
}

type Leaving = { about: string; leave: () => void; stay: () => void }

/**
 * Where the welcome happens: the terminal of the applicant, which guides
 * them, the sheets they fill in, and the evaluator behind its glass. Only the
 * sheets scroll.
 */
export function Office({
  says,
  alarm,
  alarmId,
  evaluator,
  telegram,
  exit,
  bar,
  laid,
  leaving,
  children,
}: Props) {
  return (
    <div data-theme="relay" data-office className="flex h-dvh flex-col">
      <Header page="Resume" />
      <div className={bar ? `${styles.room} ${styles.withBar}` : styles.room}>
        <div className={styles.scene}>
          <div aria-hidden="true" className={styles.counter} />
          <div className={`${styles.grid} ${styles.stage}`}>
            <div aria-hidden="true" className={styles.hall} />
            <div aria-hidden="true" className={styles.side} />
            <div aria-hidden="true" className={styles.post} />
            {laid && <Duct {...laid} />}
            <Terminal says={says} alarm={alarm} alarmId={alarmId} />
            <div className={styles.evaluator}>
              <EvaluatorWindow small says={evaluator} />
            </div>
            {telegram && <Telegram />}
          </div>
        </div>
        <main>
          {bar && (
            <div className={styles.barRow}>
              <div className={styles.grid}>
                <p id={bar.id} className={styles.bar}>
                  {bar.says}
                </p>
              </div>
            </div>
          )}
          <div className={styles.sheets}>
            <div className={`${styles.grid} ${styles.page}`}>
              <div className={styles.column}>{children}</div>
            </div>
          </div>
        </main>
        {exit && <WayOut about={exit} />}
        {leaving && <LeaveQuestion {...leaving} />}
      </div>
    </div>
  )
}

// How long each letter takes to appear, as on an old terminal.
const MS_A_LETTER = 20

/** The applicant's own machine, which talks: it is the one on their side. */
function Terminal({ says, alarm, alarmId }: Pick<Props, 'says' | 'alarm' | 'alarmId'>) {
  // Each word appears once the letters before it, and their spaces, are typed.
  const words = says.split(' ').map((word, index, all) => ({
    word: `${word} `,
    at: all.slice(0, index).reduce((letters, before) => letters + before.length + 1, 0),
  }))
  const letters = says.length + 1
  return (
    <>
      <div
        role="img"
        aria-label="Your terminal: small, crooked, propped up with folded paper, with a finished resume sticking out of it"
        className={styles.terminal}
      />
      <section aria-label="Your terminal says" className={styles.screen}>
        {alarm && (
          <p role="alert" id={alarmId} className={styles.alarm}>
            {alarm}
          </p>
        )}
        {/* For the eyes. A screen reader hears it once, whole, below. Another
            line is another paragraph: it is typed from the start. */}
        <p key={says} data-testid="terminal-words" aria-hidden="true">
          {words.map(({ word, at }, index) => (
            <span
              key={index}
              className={styles.word}
              style={{ animationDelay: `${at * MS_A_LETTER}ms` }}
            >
              {word}
            </span>
          ))}
          <span
            className={styles.cursor}
            style={{ animationDelay: `${letters * MS_A_LETTER}ms` }}
          />
        </p>
        <p role="status" className="sr-only">
          {says}
        </p>
      </section>
    </>
  )
}

// One for each step of the resume, and the last one for the search.
const LENGTHS = [0, 1, 2, 3, 4, 5, 6]

/**
 * The duct, from the terminal towards the evaluator: a length for each step
 * done. The last one says how much that is.
 */
function Duct({ count, fresh }: { count: number; fresh: boolean }) {
  return (
    <>
      <div aria-hidden="true" className={`${duct.drop} ${styles.down}`} />
      <div aria-hidden="true" className={styles.strip}>
        <span className={`${duct.elbow} ${styles.turned}`} />
        {LENGTHS.map((at) => {
          const look =
            at < count
              ? `${duct.pipe} ${styles.length} ${fresh && at === count - 1 ? styles.fresh : ''}`
              : `${styles.hole} ${at === count ? styles.next : ''}`
          return at < LENGTHS.length - 1 ? (
            <span key={at} className={look} />
          ) : (
            <span key={at} className={`${look} ${styles.last}`}>
              <span data-testid="duct-done">
                {`${Math.round((count / LENGTHS.length) * 100)}% done`}
              </span>
            </span>
          )
        })}
        <span className={`${duct.pipe} ${styles.end}`} />
      </div>
    </>
  )
}

const TELEGRAM = [
  'FILE RECEIVED STOP',
  'FILE IS A PHOTOGRAPH STOP',
  'OF A RESUME STOP',
  'RESULT UNCHANGED STOP',
]

/** The opinion of the evaluator on a scan. What happened is said plainly on the sheet. */
const Telegram = () => (
  <section aria-label="Telegram from the evaluator" className={styles.telegram}>
    <h2 className="text-[28px]">Telegram</h2>
    <p className="mt-1 border-b-2 border-sheet-ink pb-2 text-[13px]">
      From: evaluator, window 07.
      <br />
      To: your terminal.
      <br />
      Copy to you.
    </p>
    <ul className="mt-2.5 flex flex-col items-start gap-1 text-[13px]">
      {TELEGRAM.map((line) => (
        <li key={line} className="bg-[#c5bf9f] px-[7px] py-0.5">
          {line}
        </li>
      ))}
    </ul>
  </section>
)

/** Out to Postings, whatever is not done yet. */
function WayOut({ about }: { about: string }) {
  const id = useId()
  return (
    <Link to="/" aria-label="Skip for now" aria-describedby={id} className={styles.exit}>
      <b>Skip for now</b>
      <span id={id}>{about}</span>
    </Link>
  )
}

/**
 * Whoever leaves with something unsaved is asked first, on a sheet over the
 * others. It takes the focus, and gives it back.
 */
function LeaveQuestion({ about, leave, stay }: Leaving) {
  const id = useId()
  const keep = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const before = document.activeElement
    keep.current?.focus()
    return () => {
      if (before instanceof HTMLElement) before.focus()
    }
  }, [])
  return (
    <div className={styles.leaving}>
      <div className={styles.grid}>
        <div
          role="alertdialog"
          aria-labelledby={`${id}-title`}
          aria-describedby={`${id}-about`}
          onKeyDown={(event) => event.key === 'Escape' && stay()}
          className="paper pointer-events-auto col-start-2 mx-[-8px] mb-3.5 border-[3px] border-sheet-ink bg-[#b4b59c] px-5 pt-4 pb-[18px] shadow-[0_0_0_3px_#b4b59c]"
        >
          <h2 id={`${id}-title`} className="text-[28px]">
            Your changes are not saved
          </h2>
          <p id={`${id}-about`} className="mt-1.5">
            {about}
          </p>
          <div className="mt-3.5 flex justify-end gap-3">
            <button
              type="button"
              onClick={leave}
              className={`${OUTLINED} min-h-10 px-[18px] pb-0.5`}
            >
              Leave without saving
            </button>
            <button
              ref={keep}
              type="button"
              onClick={stay}
              className={`${KEY} min-h-10 px-[18px] pb-0.5`}
            >
              Keep editing
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
