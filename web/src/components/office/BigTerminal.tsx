import { Link, type LinkProps } from 'react-router'

import styles from './BigTerminal.module.css'
import { Cursor, typedAt, typing, Words } from './Typed'

type Props = {
  says: string
  /** Where it sends the applicant, and what it adds. */
  next: { link: string; to: string; state?: LinkProps['state']; rest: string }
  /** Whether the sheet sticking out of it has nothing written on it. */
  blank?: boolean
  /** Where it stands. */
  className: string
}

/** The terminal of the applicant with nothing open: it takes the room. */
export function BigTerminal({ says, next, blank = false, className }: Props) {
  const linkAt = typing(says)
  const restAt = linkAt + typing(next.link)
  return (
    <div className={`${styles.terminal} ${className}`}>
      <div
        role="img"
        aria-label={`Your terminal, large and alone in a dark office, with ${blank ? 'a blank sheet' : 'a finished resume'} sticking out of it. Behind it, one lamp is on over an empty chair turned towards you.`}
        className={`${styles.picture} ${blank ? styles.blank : ''}`}
      />
      {/* All of it is typed again when what it says changes. */}
      <section key={says} aria-label="Your terminal says" className={styles.screen}>
        <p>
          <Words text={says} />
        </p>
        <p className="mt-2 max-w-[328px]">
          <Link to={next.to} state={next.state} {...typedAt(linkAt)}>
            {next.link}
          </Link>
          <Words text={next.rest} after={restAt} />
          <Cursor after={restAt + typing(next.rest)} />
        </p>
      </section>
    </div>
  )
}
