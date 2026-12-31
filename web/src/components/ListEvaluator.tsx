import { EvaluatorFrame } from './Evaluator'
import styles from './Scene.module.css'

/** Another evaluator, up close over the list. It never changes: the other one does the talking. */
export const ListEvaluator = () => (
  <EvaluatorFrame
    name="Evaluator of the list"
    number="08"
    says="I am only resting one eye."
    className={styles.close}
    glass={
      <div
        role="img"
        aria-label="Behind the glass, up close, a cracked porcelain face with one eye closed. The other one watches."
        className={styles.glass}
      />
    }
  />
)
