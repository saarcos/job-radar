import styles from './Typed.module.css'

// How long each letter takes to appear, as on an old terminal.
const MS_A_LETTER = 20

/** What the terminal says, typed word by word. A new line is typed again. */
export function Typed({ says }: { says: string }) {
  // Each word appears once the letters before it, and their spaces, are typed.
  const words = says.split(' ').map((word, index, all) => ({
    word: `${word} `,
    at: all.slice(0, index).reduce((letters, before) => letters + before.length + 1, 0),
  }))
  const letters = says.length + 1
  return (
    <>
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
    </>
  )
}
