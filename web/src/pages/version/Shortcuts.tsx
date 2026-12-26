import { useModel, useSpend } from '../../api/queries'
import { FREE, has, INSTRUCTIONS, priceOf, toggled, WRITING } from './lines'
import styles from './Shortcuts.module.css'

type Props = {
  note: string
  onChange: (note: string) => void
  /** A model is writing: there is nothing to ask for meanwhile. */
  writing: boolean
}

/** The terminal, offering instructions for the model: each is a line of the note. */
export function Shortcuts({ note, onChange, writing }: Props) {
  const local = useModel('resume').data?.local
  const average = useSpend().data?.average_resume_usd
  // Until it is known which model it is, there is no price to say.
  const price = local ? FREE : local === false && average && priceOf(average)
  if (writing) {
    return (
      // The strip over the resume already says it to who only hears it.
      <div aria-hidden="true" className={styles.offer}>
        <p>{WRITING}</p>
        <div className={styles.working}>
          {[0, 0.3, 0.6, 0.9, 1.2, 1.5].map((delay) => (
            <span key={delay} style={{ animationDelay: `${delay}s` }} />
          ))}
        </div>
      </div>
    )
  }
  return (
    <div className={styles.offer}>
      <p>
        You could write the instruction yourself. Or click one of mine. I wrote them so you
        wouldn't have to think.
      </p>
      <ul aria-label="Instructions the terminal has ready" className="my-3 flex flex-wrap gap-[9px]">
        {INSTRUCTIONS.map(({ name, order }) => (
          <li key={name}>
            <button
              type="button"
              aria-pressed={has(note, order)}
              onClick={() => onChange(toggled(note, order))}
              className={styles.key}
            >
              {name}
            </button>
          </li>
        ))}
      </ul>
      <p>
        I can rephrase. I can't invent. The checker flags any number or technology that isn't yours.
        I had better drafts.
      </p>
      {price && <p className="mt-[7px]">{price}</p>}
    </div>
  )
}
