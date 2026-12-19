import { useId } from 'react'

import { type FactsDraft, postTyped } from '../../api/client'
import { TextArea } from '../../components/form/Field'
import { AskModel } from './AskModel'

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
  onDraft: (draft: FactsDraft) => void
  onBack: () => void
}

/** What the user did, written in a hurry: the model words it. */
export function FromText({ text, onChange, onDraft, onBack }: Props) {
  const guide = useId()
  return (
    <AskModel
      title="Tell it in your own words"
      sent="What you write is"
      action={{ label: 'Write my resume', pending: 'Writing' }}
      ask={() => postTyped(text)}
      onDraft={onDraft}
      onBack={onBack}
      unsaved={text.trim() !== ''}
    >
      <div>
        <p id={guide}>For each job or project, say:</p>
        <ul aria-labelledby={guide} className="list-disc pl-5">
          {TO_TELL.map((what) => (
            <li key={what}>{what}</li>
          ))}
        </ul>
      </div>
      <div>
        <p>For example, written in a hurry:</p>
        <blockquote className="mt-2 border-l-2 border-muted/50 pl-4 text-muted">
          I work at Acme since March 2021, I am a developer there. I made the billing service with
          Python and Postgres, before it was a spreadsheet and it took two days a month, now it
          takes an hour. From January 2019 to February 2021 I was at Globex, support and small
          fixes in PHP. On my own I made an app in React to split expenses, about 50 people use
          it. I speak Spanish and English.
        </blockquote>
      </div>
      <TextArea
        label="What you have done"
        hint="30 words at least, and the more the better. Do not mind how it is written, nor add your name or contact details: you fill them in next. Your resume stays in the language you use here, English or Spanish."
        value={text}
        onChange={onChange}
      />
    </AskModel>
  )
}
