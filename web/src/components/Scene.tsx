import type { Reply } from '../evaluator'
import type { Marks } from '../marks'
import { useWorks } from '../works'
import { Assistant } from './Assistant'
import { COLUMNS } from './Columns'
import duct from './Duct.module.css'
import { Evaluator } from './Evaluator'
import styles from './Scene.module.css'

type Props = {
  /** The id of the open posting, as it is in the address. */
  posting?: string
  /** Whether the terminal is also on the desk, large: that one does the talking. */
  silent?: boolean
  statusOf: Marks['statusOf']
  reply: Reply | null
}

/**
 * The office behind the columns: the machine that rejects, the one that writes
 * for the user, and the duct that will soon join them without the user.
 */
export function Scene({ posting, silent = false, statusOf, reply }: Props) {
  // It can be read, but it is not announced: it would never stop.
  const installed = useWorks()
  return (
    <div className={styles.scene}>
      <div aria-hidden="true" className={styles.counter} />
      <div className={`relative h-full ${COLUMNS}`}>
        <section
          aria-label="Notice of works"
          className="mt-2 max-w-[304px] self-start justify-self-start border-2 border-line bg-scope px-3.5 pt-2 pb-2.5"
        >
          <h2 className="text-[23px]">Notice of works</h2>
          <p className="mt-1">
            {`The duct is ${installed}% installed. After that, you need not come in.`}
          </p>
        </section>
        <Evaluator reply={reply} posting={posting} />
        <section aria-label="Your drafting assistant" className={styles.assistant}>
          <div className={styles.duct}>
            <span aria-hidden="true" className={`${duct.pipe} ${styles.pipe}`} />
            <span className={styles.missing}>
              <span>{`${100 - installed}% to go`}</span>
            </span>
            <span aria-hidden="true" className={`${duct.pipe} ${styles.pipe}`} />
            <span aria-hidden="true" className={duct.elbow} />
          </div>
          <div aria-hidden="true" className={`${duct.drop} ${styles.drop}`} />
          <div
            role="img"
            aria-label="A small, crooked terminal propped up with folded paper, with a finished resume sticking out of it"
            className={styles.terminal}
          />
          <div className={styles.terminal} style={{ background: 'none' }}>
            <p data-testid="assistant-line" className={styles.screen}>
              {posting !== undefined ? (
                <Assistant id={Number(posting)} statusOf={statusOf} />
              ) : (
                !silent && 'Choose one. I will do the talking.'
              )}
            </p>
          </div>
        </section>
      </div>
    </div>
  )
}
