import styles from './BigTerminal.module.css'

type Props = {
  /** What the picture shows, for whoever does not see it. */
  picture: string
  /** Whether the sheet sticking out of it has nothing written on it. */
  blank?: boolean
  /** Whether it is drawn smaller, as when it shares the room. */
  small?: boolean
  /** All it says, as a text: when it changes, all of it is typed again. */
  says: string
  /** The same, in paragraphs: see Typed. */
  children: React.ReactNode
  /** Where it stands. */
  className?: string
}

/** The terminal of the applicant with nothing open: it takes the room. */
export const BigTerminal = ({
  picture,
  blank = false,
  small = false,
  says,
  children,
  className = '',
}: Props) => (
  <div className={`${styles.terminal} ${small ? styles.small : ''} ${className}`}>
    <div
      role="img"
      aria-label={picture}
      className={`${styles.picture} ${blank ? styles.blank : ''}`}
    />
    <section key={says} aria-label="Your terminal says" className={styles.screen}>
      {children}
    </section>
  </div>
)

/** Where it stands with nothing else around: as large as the room lets it be. */
export const EmptyDesk = ({ children }: { children: React.ReactNode }) => (
  <div className={styles.desk}>{children}</div>
)
