import styles from './Typed.module.css'

// How long each letter takes to appear, as on an old terminal.
const MS_A_LETTER = 20

/** How long a text takes to be typed, in ms. */
export const typing = (text: string) => text.length * MS_A_LETTER

/** What appears once so many ms have been typed. */
export const typedAt = (ms: number) => ({
  className: styles.word,
  style: { animationDelay: `${ms}ms` },
})

type WordsProps = {
  text: string
  /** How long after everything else, in ms. */
  after?: number
}

/** A text typed word by word. */
export function Words({ text, after = 0 }: WordsProps) {
  // Each word appears once the letters before it, and their spaces, are typed.
  const words = text.split(' ').map((word, index, all) => ({
    word: `${word} `,
    before: all.slice(0, index).reduce((letters, before) => letters + before.length + 1, 0),
  }))
  return words.map(({ word, before }, index) => (
    <span key={index} {...typedAt(after + before * MS_A_LETTER)}>
      {word}
    </span>
  ))
}

/** Where the terminal is writing, once it has written everything. */
export const Cursor = ({ after }: { after: number }) => (
  <span
    aria-hidden="true"
    className={styles.cursor}
    style={{ animationDelay: `${after + MS_A_LETTER}ms` }}
  />
)

/** What the terminal says, typed word by word. A new line is typed again. */
export function Typed({ says }: { says: string }) {
  return (
    <>
      {/* For the eyes. A screen reader hears it once, whole, below. Another
          line is another paragraph: it is typed from the start. */}
      <p key={says} data-testid="terminal-words" aria-hidden="true">
        <Words text={says} />
        <Cursor after={typing(says)} />
      </p>
      <p role="status" className="sr-only">
        {says}
      </p>
    </>
  )
}
