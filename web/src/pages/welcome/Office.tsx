import { useId } from 'react'
import { Link } from 'react-router'

import { EvaluatorWindow } from '../../components/Evaluator'
import styles from './Office.module.css'

type Props = {
  /** What the terminal says. A new line is typed again, word by word. */
  says: string
  /** An error in red above it, announced as one. */
  alarm?: string
  /** Its id, so that the field it is about is described by it. */
  alarmId: string
  /** What the evaluator has received. */
  received: string
  /** Whether it sends a telegram: only about a scan. */
  telegram?: boolean
  /** Whether the way out is on the wall. */
  exit?: boolean
  /** The sheet on the desk. */
  children: React.ReactNode
}

/**
 * Where the welcome happens: the terminal of the applicant, which guides
 * them, the sheets they fill in, and the evaluator behind its glass. Only the
 * sheets scroll.
 */
export function Office({ says, alarm, alarmId, received, telegram, exit, children }: Props) {
  return (
    <div className={styles.room}>
      <div className={styles.scene}>
        <div aria-hidden="true" className={styles.counter} />
        <div className={`${styles.grid} ${styles.stage}`}>
          <div aria-hidden="true" className={styles.hall} />
          <div aria-hidden="true" className={styles.side} />
          <div aria-hidden="true" className={styles.post} />
          <Terminal says={says} alarm={alarm} alarmId={alarmId} />
          <div className={styles.evaluator}>
            <EvaluatorWindow small says={received} />
          </div>
          {telegram && <Telegram />}
        </div>
      </div>
      <main className={styles.sheets}>
        <div className={`${styles.grid} ${styles.page}`}>
          <div className={styles.column}>{children}</div>
        </div>
      </main>
      {exit && <WayOut />}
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

/** Out to Postings, without a resume. */
function WayOut() {
  const about = useId()
  return (
    <Link to="/" aria-label="Skip for now" aria-describedby={about} className={styles.exit}>
      <b>Skip for now</b>
      <span id={about}>Nothing is lost. It is under Resume whenever you want it.</span>
    </Link>
  )
}
