import styles from './TerminalStrip.module.css'
import { Typed } from './Typed'

/** The terminal over a form: what it has to say about it. */
export const TerminalStrip = ({ says }: { says: string }) => (
  <section aria-label="Your terminal says" className={styles.strip}>
    <Typed says={says} />
  </section>
)
