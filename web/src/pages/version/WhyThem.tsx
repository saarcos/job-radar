import { useState } from 'react'

import { messageOf, type ResumeVersionDetail } from '../../api/client'
import type { useRewriteInterest } from '../../api/queries'
import { NOT_COPIED, useCopy } from '../../components/copy'
import { TextArea } from '../../components/form/Field'
import { KEY, OUTLINED, PROBLEM } from '../../components/office/paper'
import { orNull } from '../../facts'
import type { Review } from '../../resume'
import { below, Marked } from './Notes'
import { Part } from './Part'

type Props = {
  version: ResumeVersionDetail
  /** The company, once it is read. */
  company: string | undefined
  /** The text, as it is being edited. */
  value: string
  onChange: (value: string) => void
  review: Review
  rewrite: ReturnType<typeof useRewriteInterest>
  /** Whether there is something to save, or being saved: the model would replace it. */
  unsaved: boolean
  /** Whether a model is writing the whole resume. */
  regenerating: boolean
}

/**
 * Why the user wants the job, for the form that asks it. It comes with the
 * resume and is saved with it, but it is not printed. A model can write only
 * this again.
 */
export function WhyThem({
  version,
  company = 'the company',
  value,
  onChange,
  review,
  rewrite: { write, writing, error, forget },
  unsaved,
  regenerating,
}: Props) {
  const { sent, content } = version
  const [reason, setReason] = useState('')
  const [asking, setAsking] = useState(false)
  const { copy, copied, failed } = useCopy(value.trim())

  const none = content.interest === ''
  if (sent && none) return null
  const open = !sent && (asking || none || writing || error !== null)

  return (
    <Part title="Why them">
      <p className="mt-3 text-[#33362b]">
        {`For the form that asks why you are interested in ${company}. It is not in the PDF.`}
      </p>
      {/* Not to be changed while a model writes what will replace it. */}
      <fieldset disabled={sent || writing} className="mt-3 min-w-0">
        <Marked field="interest" review={review}>
          <TextArea
            label="Why them"
            labelled
            name="interest"
            optional
            value={value}
            onChange={onChange}
            grows={4}
            hint={below({
              field: 'interest',
              where: 'This text',
              // What is found in it may be from the reason that the user gave.
              review: { ...review, edited: true },
            })}
          />
        </Marked>
      </fieldset>
      {value.trim() && (
        <div className="mt-1.5 flex justify-between gap-3 text-[13.5px]">
          <p>Forms often take up to 1,000 characters.</p>
          <p className="font-bold">{`${value.trim().length.toLocaleString('en')} characters`}</p>
        </div>
      )}
      {open && (
        <div className="mt-4 border-t-2 border-sheet-ink pt-4">
          <TextArea
            label="Your real reason"
            optional
            value={reason}
            onChange={setReason}
            grows={1}
            hint={
              none
                ? 'The model writes this text from it, your facts and the posting. The rest of the resume stays as it is.'
                : 'The model writes this text again from it. The rest of the resume stays as it is.'
            }
          />
        </div>
      )}
      <div className="mt-4 flex flex-wrap items-center justify-end gap-3.5">
        <p role="status">
          {writing
            ? 'A model is writing it: this can take a minute.'
            : open && unsaved
              ? 'Save your changes first'
              : copied && 'Copied'}
        </p>
        {open ? (
          <>
            {!none && !writing && (
              <button
                type="button"
                onClick={() => {
                  setAsking(false)
                  forget()
                }}
                className={`${OUTLINED} ${SIZE}`}
              >
                Keep this one
              </button>
            )}
            <button
              type="button"
              disabled={unsaved || writing || regenerating}
              onClick={() => write(orNull(reason), { onSuccess: () => setAsking(false) })}
              className={`${KEY} ${SIZE} min-w-[150px]`}
            >
              {writing ? 'Writing' : 'Write it'}
            </button>
          </>
        ) : (
          <>
            {!sent && (
              <button
                type="button"
                onClick={() => setAsking(true)}
                className={`${OUTLINED} ${SIZE}`}
              >
                Write only this again
              </button>
            )}
            {value.trim() && (
              <button type="button" onClick={copy} className={`${KEY} ${SIZE} min-w-[150px]`}>
                Copy
              </button>
            )}
          </>
        )}
      </div>
      {open && error && (
        <p role="alert" className={`${PROBLEM} text-right`}>
          {messageOf(error)}
        </p>
      )}
      {!open && failed && (
        <p role="alert" className={`${PROBLEM} text-right`}>
          {NOT_COPIED}
        </p>
      )}
    </Part>
  )
}

const SIZE = 'min-h-10 px-4 pb-0.5'
