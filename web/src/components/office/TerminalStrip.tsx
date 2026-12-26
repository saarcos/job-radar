import styles from './TerminalStrip.module.css'
import { Typed } from './Typed'

type Props = {
  /** What is on its screen, for whoever does not see it. */
  name: string
  /** Whether it can say many lines: the terminal then stands at the top of it. */
  tall?: boolean
  className?: string
  children: React.ReactNode
}

/** The screen of the terminal, as wide as the sheet it is on. */
export const Strip = ({ name, tall = false, className = '', children }: Props) => (
  <section aria-label={name} className={`${styles.strip} ${tall ? styles.tall : ''} ${className}`}>
    {children}
  </section>
)

/** The terminal over a form: what it has to say about it. */
export const TerminalStrip = ({ says }: { says: string }) => (
  <Strip name="Your terminal says">
    <Typed says={says} />
  </Strip>
)
