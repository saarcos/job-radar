import { useContext, useId } from 'react'

import { messageOf, sentence } from '../../api/client'
import { useSuggestions } from '../../api/queries'
import { splitList } from '../../facts'
import { ON_PAPER, Problems } from '../form/Field'

/** A word as the filter compares it: without accents nor capitals. */
const key = (word: string) => word.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

const has = (words: string[], word: string) => words.some((one) => key(one) === key(word))

/** The words, and then those of the others that are not there yet. */
export function withWords(words: string[], others: string[]): string[] {
  const all = [...words]
  for (const word of others) if (!has(all, word)) all.push(word)
  return all
}

const without = (words: string[], others: string[]) => words.filter((one) => !has(others, one))

type Props = {
  words: string[]
  onWords: (words: string[]) => void
  /** What is written in Any other word and not added yet: it is saved too. */
  typed: string
  onTyped: (typed: string) => void
  /** What the words find, kept in sight while they change. */
  counter: React.ReactNode
}

/**
 * The words a posting has to mention, chosen instead of remembered: those of
 * the resume, every spelling of a role, and the technologies. What is stored
 * is only the list: what is marked comes from it.
 */
export function WordPicker({ words, onWords, typed, onTyped, counter }: Props) {
  const about = useId()
  const suggestions = useSuggestions()
  const { titles = [], roles = [], technologies = [] } = suggestions.data ?? {}
  const offered = [...titles, ...roles.flatMap((role) => role.words), ...technologies]
  const others = words.filter((word) => !has(offered, word))
  const problem = useContext(Problems).find(({ field }) => field.startsWith('include_keywords'))

  const toggle = (word: string) =>
    onWords(has(words, word) ? without(words, [word]) : withWords(words, [word]))

  return (
    <fieldset aria-describedby={about} className="min-w-0 space-y-4">
      <legend className="text-sm font-medium office:font-display office:text-[27px] office:leading-none office:font-extrabold">
        Words to look for{' '}
        <span className="font-normal text-muted office:font-office office:text-sm">(optional)</span>
      </legend>
      <p id={about} className="text-sm">
        A posting has to mention one of them, in its title or its description, as a whole word.{' '}
        <b>backend and back-end are two different words</b>: add every spelling.
      </p>
      {counter}
      {problem && <p className="text-sm text-danger">{sentence(problem.message)}</p>}
      {suggestions.error && (
        <p className="text-sm text-muted">
          The suggestions could not be read. {messageOf(suggestions.error)}
        </p>
      )}
      {titles.length > 0 && (
        <Group
          label="From your resume"
          hint="Your headline and your job titles. One click takes a word out, another puts it back."
        >
          {titles.map((title) => (
            <Chip key={title} word={title} on={has(words, title)} onClick={() => toggle(title)} />
          ))}
        </Group>
      )}
      {roles.length > 0 && (
        <Group label="By role" hint="One click adds every spelling, in English and in Spanish.">
          {roles.map((role) => {
            const on = role.words.some((word) => has(words, word))
            return (
              <button
                key={role.name}
                type="button"
                aria-pressed={on}
                aria-label={`${role.name}, ${role.words.length} spellings`}
                onClick={() =>
                  onWords(on ? without(words, role.words) : withWords(words, role.words))
                }
                className={`${CHIP} font-semibold office:min-h-9 ${on ? ROLE_PRESSED : RELEASED}`}
              >
                <span aria-hidden="true">{on ? '✓' : '+'}</span>
                {role.name}
              </button>
            )
          })}
          {roles.map((role) => {
            const present = words.filter((word) => has(role.words, word))
            return (
              present.length > 0 && (
                <div
                  key={role.name}
                  className="grid w-full grid-cols-[6rem_minmax(0,1fr)] items-start gap-2 bg-pane p-2"
                >
                  <p className="pt-1 font-semibold">{role.name}</p>
                  <div className="flex flex-wrap gap-2">
                    {present.map((word) => (
                      <Removable key={word} word={word} onRemove={() => toggle(word)} />
                    ))}
                  </div>
                </div>
              )
            )
          })}
        </Group>
      )}
      {technologies.length > 0 && (
        <Group
          label="Your technologies"
          hint="Off by default. They match anywhere in a description, so they let in a lot."
        >
          {technologies.map((name) => (
            <Chip key={name} word={name} on={has(words, name)} onClick={() => toggle(name)} />
          ))}
        </Group>
      )}
      <OtherWords
        typed={typed}
        onTyped={onTyped}
        others={others}
        onAdd={() => {
          onWords(withWords(words, splitList(typed)))
          onTyped('')
        }}
        onRemove={(word) => toggle(word)}
      />
    </fieldset>
  )
}

const CHIP = 'inline-flex min-h-8 items-center gap-2 rounded border-2 px-3 pb-px'
// On paper, in its ink; a role, as a key that stays down.
const PRESSED =
  'border-scope bg-scope text-white hover:bg-scope-light office:border-sheet-ink office:bg-sheet-ink office:text-[#e6e6d5] office:hover:bg-[#3b4136]'
const ROLE_PRESSED =
  'border-scope bg-scope text-white hover:bg-scope-light office:border-sheet-ink office:bg-[#7f8878] office:text-[#0f110c] office:shadow-[inset_0_3px_0_#454c40] office:hover:bg-[#8d9685]'
const RELEASED =
  'border-dashed border-muted/60 hover:bg-hover office:border-[#55584a] office:hover:bg-[#b4b59c]'

function Group({
  label,
  hint,
  children,
}: {
  label: string
  hint: string
  children: React.ReactNode
}) {
  const id = useId()
  return (
    <fieldset aria-describedby={id}>
      <legend className="text-sm font-medium office:font-bold">{label}</legend>
      <p id={id} className="text-sm text-muted office:text-[13px] office:text-[#3c3f34]">
        {hint}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">{children}</div>
    </fieldset>
  )
}

/** A word that is offered: one click marks it, another takes it out. */
const Chip = ({ word, on, onClick }: { word: string; on: boolean; onClick: () => void }) => (
  <button
    type="button"
    aria-pressed={on}
    onClick={onClick}
    className={`${CHIP} ${on ? PRESSED : RELEASED}`}
  >
    {word}
    <span aria-hidden="true">{on ? '×' : '+'}</span>
  </button>
)

/** A word that is there, and can only be taken out. */
const Removable = ({ word, onRemove }: { word: string; onRemove: () => void }) => (
  <button
    type="button"
    aria-label={`Remove ${word}`}
    onClick={onRemove}
    className={`${CHIP} ${PRESSED}`}
  >
    {word}
    <span aria-hidden="true">×</span>
  </button>
)

type OtherProps = {
  typed: string
  onTyped: (typed: string) => void
  others: string[]
  onAdd: () => void
  onRemove: (word: string) => void
}

function OtherWords({ typed, onTyped, others, onAdd, onRemove }: OtherProps) {
  const id = useId()
  return (
    <div role="group" aria-labelledby={`${id}-label`}>
      <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium office:font-bold">
        Any other word
      </label>
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          aria-describedby={`${id}-hint`}
          value={typed}
          onChange={(event) => onTyped(event.target.value)}
          onKeyDown={(event) => {
            // Not the form's Save: the word is what was being written. While a
            // character is being composed, Enter only accepts it.
            if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
            event.preventDefault()
            onAdd()
          }}
          className={`block min-w-0 flex-1 rounded border border-muted/50 bg-white px-3 py-2 ${ON_PAPER}`}
        />
        <button
          type="button"
          onClick={onAdd}
          className="rounded border border-muted/50 px-4 font-medium hover:bg-pane office:border-2 office:border-sheet-ink office:font-bold office:text-sheet-ink"
        >
          Add
        </button>
      </div>
      <p
        id={`${id}-hint`}
        className="mt-1 text-sm text-muted office:text-[13px] office:text-[#3c3f34]"
      >
        Several at once, separated by commas.
      </p>
      {others.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {others.map((word) => (
            <Removable key={word} word={word} onRemove={() => onRemove(word)} />
          ))}
        </div>
      )}
    </div>
  )
}
