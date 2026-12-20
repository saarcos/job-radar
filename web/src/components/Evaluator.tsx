import { useEffect, useState, useSyncExternalStore } from 'react'

import { type Reply, REPLY_MS, SCRIPT } from '../evaluator'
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
    <section aria-label="Evaluator" className={styles.window}>
      <div className={styles.bar}>
        <span>Evaluator</span>
        <span className={styles.address}>
          {`system://window-07${posting ? `/jr-${posting}` : ''}`}
        </span>
        <i aria-hidden="true" />
        <i aria-hidden="true" />
      </div>
      <div
        role="img"
        aria-label="Behind the glass, a machine with a cracked porcelain face. It has lenses for eyes, half-closed lids and a bundle of cables that comes out of its mouth and hangs like a tie. A mechanical arm holds a stamp."
        className={styles.glass}
      >
        <div className={styles.eyelids} />
      </div>
      {/* It can be read, but it is not announced: it would never stop. */}
      <p
        data-testid="evaluator-line"
        className={`${styles.line} ${!replying && line.alarm ? styles.alarm : ''}`}
      >
        {replying?.says ?? line.says}
      </p>
      <p role="status" className="sr-only">
        {replying?.says}
      </p>
      <div aria-hidden="true" className={styles.slot} />
    </section>
  )
}

const REDUCED = '(prefers-reduced-motion: reduce)'

const useReducedMotion = () =>
  useSyncExternalStore(
    (onChange) => {
      const query = matchMedia(REDUCED)
      query.addEventListener('change', onChange)
      return () => query.removeEventListener('change', onChange)
    },
    () => matchMedia(REDUCED).matches,
  )
