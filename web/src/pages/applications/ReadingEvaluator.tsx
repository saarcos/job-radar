import { EvaluatorFrame } from '../../components/Evaluator'
import styles from './ReadingEvaluator.module.css'

/** Where each sheet of the belt is, counted from the stamp: those past it are stamped. */
const BELT = [2, 1, 0, -1, -2, -3, -4]

/** The same sheets piled up, for whoever asks for less motion. */
const PILE = ['3px 6px', '-4px 2px', '2px -2px', '-2px -6px', '4px -10px', '0px -14px']

type Props = {
  /** Whether it has anything to read. */
  busy: boolean
}

/** The evaluator with its reading glasses on, stamping what goes by before it is read. */
export const ReadingEvaluator = ({ busy }: Props) => (
  <div className={styles.reading}>
    <EvaluatorFrame
      at="/archive"
      says="Next."
      glass={
        <div
          role="img"
          aria-label={`Behind the glass, the evaluator, with half-moon reading glasses down on its nose. ${
            busy
              ? 'Lines of text race across the lenses. In front of it, sheets go by on a belt and each one is stamped before it can be read.'
              : 'The belt in front of it is empty.'
          }`}
          className={`${styles.glass} ${busy ? styles.busy : ''}`}
        >
          {busy && <div className={styles.lenses} />}
          <div className={styles.belt}>
            {busy && (
              <>
                <div className={styles.moving}>
                  {BELT.map((place) => (
                    <span
                      key={place}
                      className={styles.sheet}
                      style={{ '--place': place } as React.CSSProperties}
                    >
                      {place < 2 && <i className={place === 1 ? styles.falling : undefined} />}
                    </span>
                  ))}
                </div>
                <div className={styles.pile}>
                  {PILE.map((translate) => (
                    <span key={translate} className={styles.sheet} style={{ translate }}>
                      <i />
                    </span>
                  ))}
                </div>
              </>
            )}
          </div>
          <div className={styles.arm} />
        </div>
      }
    />
  </div>
)
