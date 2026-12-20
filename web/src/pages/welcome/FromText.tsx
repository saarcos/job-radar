import { useId } from 'react'

import { type FactsDraft, postTyped } from '../../api/client'
import { AskModel } from './AskModel'
import { type Failure, MIN_WORDS, wordsIn } from './lines'

// What makes a bullet good, so that the model has it and need not ask.
const TO_TELL = [
  'what you did',
  'with which technologies',
  'what changed: a number, a time, how many people use it',
  'from when to when, with the months',
]

type Props = {
  text: string
  onChange: (text: string) => void
  pending: boolean
  failure: Failure | null
  /** Whether it was not sent for being too short: the field is what is wrong. */
  short: boolean
  /** Where the terminal and the sheet say what went wrong. */
  ids: { alarm: string; problem: string }
  onAsk: (ask: () => Promise<FactsDraft>) => void
  /** It was too short to send: nothing was asked. */
  onShort: (words: number) => void
  onBack: () => void
}

/** What the user did, written in a hurry: the model words it. */
export function FromText({
  text,
  onChange,
  pending,
  failure,
  short,
  ids,
  onAsk,
  onShort,
  onBack,
}: Props) {
  const guide = useId()
  const field = useId()
  const count = useId()
  const hint = useId()
  const words = wordsIn(text)
  const about = [count, hint, failure?.onSheet && ids.problem, failure?.alarm && ids.alarm]
  return (
    <AskModel
      title="Tell it in your own words"
      sent="What you write is"
      action={{ label: 'Write my resume', pending: 'Writing' }}
      pending={pending}
      problem={failure?.onSheet}
      problemId={ids.problem}
      onSubmit={() => (words < MIN_WORDS ? onShort(words) : onAsk(() => postTyped(text)))}
      onBack={onBack}
      unsaved={text.trim() !== ''}
    >
      <div className="mt-4 grid grid-cols-[222px_minmax(0,1fr)] gap-5">
        <div>
          <p id={guide}>For each job or project, say:</p>
          <ul
            aria-labelledby={guide}
            className="mt-2 flex list-[square] flex-col gap-[7px] pl-[18px]"
          >
            {TO_TELL.map((what) => (
              <li key={what}>{what}</li>
            ))}
          </ul>
        </div>
        {/* A clipping, pinned to the sheet. */}
        <div className="paper rotate-[0.7deg] bg-[#b4b59c] px-4 pt-[13px] pb-[15px] text-[13.5px] leading-normal">
          <p className="font-bold">For example, written in a hurry:</p>
          <blockquote className="mt-1.5">
            I work at Acme since March 2021, I am a developer there. I made the billing service with
            Python and Postgres, before it was a spreadsheet and it took two days a month, now it
            takes an hour. From January 2019 to February 2021 I was at Globex, support and small
            fixes in PHP. On my own I made an app in React to split expenses, about 50 people use
            it. I speak Spanish and English.
          </blockquote>
        </div>
      </div>
      <div className="mt-5 flex items-baseline justify-between gap-4">
        <label htmlFor={field} className="font-bold">
          What you have done
        </label>
        <p id={count}>{words < MIN_WORDS ? `${words} of ${MIN_WORDS} words` : `${words} words`}</p>
      </div>
      <textarea
        id={field}
        rows={7}
        value={text}
        onChange={(event) => onChange(event.target.value)}
        disabled={pending}
        aria-invalid={short || undefined}
        aria-describedby={about.filter(Boolean).join(' ')}
        className="mt-1 block w-full resize-y border-2 border-[#55584a] bg-[#e6e6d5] px-[9px] py-[7px] leading-normal text-sheet-ink placeholder:text-[#5c5f50] aria-invalid:border-3 aria-invalid:border-[#6f2a3d] aria-invalid:px-2 aria-invalid:py-1.5"
      />
      <p id={hint} className="mt-1 text-[13px] text-[#3c3f34]">
        30 words at least, and the more the better. Do not mind how it is written, nor add your name
        or contact details: you fill them in next. Your resume stays in the language you use here,
        English or Spanish.
      </p>
    </AskModel>
  )
}
