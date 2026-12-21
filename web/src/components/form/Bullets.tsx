import { useContext, useId } from 'react'

import { bulletsFrom, type Row } from '../../facts'
import { Doubt, Doubts, ON_PAPER } from './Field'
import { Rows } from './Rows'

export type BulletRow = Row<{ text: string }>

type Props = { rows: BulletRow[]; onChange: (rows: BulletRow[]) => void }

/** What the user did, a box each. Enter starts the next one. */
export function Bullets({ rows, onChange }: Props) {
  const id = useId()
  const doubts = useContext(Doubts)
  return (
    <fieldset>
      <legend className="text-sm font-medium office:font-bold">What you did</legend>
      <p className="mb-2 text-sm text-muted office:text-[13px] office:text-[#3c3f34]">
        Write numbers as digits: “2 years”, not “two years”. You can paste a whole list.
      </p>
      <Rows item="bullet" rows={rows} blank={{ text: '' }} onChange={onChange}>
        {(bullet, index, change, replace) => {
          /** The text around what is selected. */
          const around = ({ selectionStart, selectionEnd }: HTMLTextAreaElement) =>
            [bullet.text.slice(0, selectionStart), bullet.text.slice(selectionEnd)] as const

          const doubt = doubts.get(bullet.text)
          const doubtId = `${id}-${bullet.key}`

          return (
            <>
              <textarea
                aria-label={`Bullet ${index + 1}`}
                aria-describedby={doubt && doubtId}
                rows={2}
                className={`block field-sizing-content w-full rounded border border-muted/50 bg-white px-3 py-2 ${ON_PAPER}`}
                value={bullet.text}
                onChange={(event) => change({ text: event.target.value })}
                onKeyDown={(event) => {
                  // While a character is being composed, Enter only accepts it.
                  if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
                  event.preventDefault()
                  const [before, after] = around(event.currentTarget)
                  replace([{ text: before.trimEnd() }, { text: after.trimStart() }], 'start')
                }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData('text')
                  const pasted = bulletsFrom(text)
                  // Part of a bullet, and not a list: the browser pastes it.
                  if (pasted.length === 0 || pasted[0] === text.trim()) return
                  event.preventDefault()
                  const [before, after] = around(event.currentTarget)
                  const [first = '', ...rest] = [before, ...pasted, after].filter(
                    (part) => part.trim() !== '',
                  )
                  // After what was pasted: before the rest of this bullet, if there is any.
                  const caret = after.trim() === '' ? 'end' : 'start'
                  replace([{ text: first }, ...rest.map((text) => ({ text }))], caret)
                }}
              />
              {doubt && <Doubt id={doubtId}>{doubt}</Doubt>}
            </>
          )
        }}
      </Rows>
    </fieldset>
  )
}

/** The texts to send: a box left empty is not a bullet. */
export const toTexts = (rows: BulletRow[]): string[] =>
  rows.map(({ text }) => text).filter((text) => text.trim() !== '')
