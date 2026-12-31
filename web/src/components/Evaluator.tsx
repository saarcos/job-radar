import { useEffect, useState } from 'react'

import { type Reply, REPLY_MS, SCRIPT } from '../evaluator'
import { useReducedMotion } from '../motion'
import styles from './Scene.module.css'

type Props = {
  /** What it has to say about the last thing the user did. */
  reply: Reply | null
  /** The id of the posting it has open. */
  posting?: string
}

/** The machine behind the window, which has already decided. */
export function Evaluator({ reply, posting }: Props) {
  const still = useReducedMotion()
  const [at, setAt] = useState(0)
  const [said, setSaid] = useState<Reply | null>(null)
  const replying = reply === said ? null : reply
  const line = (still ? undefined : SCRIPT[at]) ?? SCRIPT[0]

  useEffect(() => {
    if (!replying && still) return
    const timer = setTimeout(
      () => {
        setSaid(reply)
        setAt(replying ? 0 : (at + 1) % SCRIPT.length)
      },
      replying ? REPLY_MS : line.ms,
    )
    return () => clearTimeout(timer)
  }, [replying, reply, still, at, line])

  return (
    // Its line can be read, but it is not announced: it would never stop.
    <EvaluatorWindow
      says={replying?.says ?? line.says}
      alarm={!replying && line.alarm}
      posting={posting}
    >
      <p role="status" className="sr-only">
        {replying?.says}
      </p>
    </EvaluatorWindow>
  )
}

type WindowProps = {
  /** What it says, below the glass. */
  says: string
  /** Whether it is an alarm, in another color. */
  alarm?: boolean
  /** The id of the posting it has open. */
  posting?: string
  /**
   * Drawn again for where it is: smaller, as in the welcome, further away; or as
   * wide as its column, with what it says over the glass, next to its face.
   */
  size?: 'small' | 'wide'
  /** What goes after its line, for a screen reader. */
  children?: React.ReactNode
}

/** The machine behind the window, saying what it is given to say. */
export function EvaluatorWindow({
  says,
  alarm = false,
  posting,
  size,
  children,
}: WindowProps) {
  return (
    <EvaluatorFrame
      at={posting && `/jr-${posting}`}
      says={says}
      alarm={alarm}
      className={size && styles[size]}
      glass={
        <div
          role="img"
          aria-label="Behind the glass, a machine with a cracked porcelain face. It has lenses for eyes, half-closed lids and a bundle of cables that comes out of its mouth and hangs like a tie. A mechanical arm holds a stamp."
          className={styles.glass}
        >
          <div className={styles.eyelids} />
        </div>
      }
    >
      {children}
      <div aria-hidden="true" className={styles.slot} />
    </EvaluatorFrame>
  )
}

type FrameProps = {
  /** Which one it is, for a screen reader: there can be two in a room. */
  name?: string
  /** The number of its window. */
  number?: string
  /** What it has open, as the end of its address. */
  at?: string
  /** What it says, below the glass. */
  says: string
  /** Whether it is an alarm, in another color. */
  alarm?: boolean
  className?: string
  /** What is seen of it. */
  glass: React.ReactNode
  children?: React.ReactNode
}

/** Its window, whatever it is doing behind the glass. */
export const EvaluatorFrame = ({
  name = 'Evaluator',
  number = '07',
  at = '',
  says,
  alarm = false,
  className = '',
  glass,
  children,
}: FrameProps) => (
  <section aria-label={name} className={`${styles.window} ${className}`}>
    <div className={styles.bar}>
      <span>Evaluator</span>
      <span className={styles.address}>{`system://window-${number}${at}`}</span>
      <i aria-hidden="true" />
      <i aria-hidden="true" />
    </div>
    {glass}
    <p data-testid="evaluator-line" className={`${styles.line} ${alarm ? styles.alarm : ''}`}>
      {says}
    </p>
    {children}
  </section>
)
