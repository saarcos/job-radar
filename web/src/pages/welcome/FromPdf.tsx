import { useId, useState } from 'react'

import { type FactsDraft, postPdf } from '../../api/client'
import { AskModel } from './AskModel'
import type { Failure } from './lines'

type Props = {
  pending: boolean
  failure: Failure | null
  /** Where the terminal and the sheet say what went wrong. */
  ids: { alarm: string; problem: string }
  onAsk: (ask: () => Promise<FactsDraft>) => void
  /** Another file was chosen: what was said of the last one no longer holds. */
  onChoose: () => void
  onBack: () => void
}

/** A resume the user already has. */
export function FromPdf({ pending, failure, ids, onAsk, onChoose, onBack }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const input = useId()
  const hint = useId()
  const about = [hint, failure?.onSheet && ids.problem, failure?.alarm && ids.alarm]
  return (
    <AskModel
      title="Import a PDF"
      sent="Its text, with your name, email and phone, is"
      action={{ label: 'Read my resume', pending: 'Reading' }}
      pending={pending}
      problem={failure?.onSheet}
      problemId={ids.problem}
      // The field is required, so there is one.
      onSubmit={() => onAsk(() => postPdf(file!))}
      onBack={onBack}
    >
      <label htmlFor={input} className="mt-[18px] block font-bold">
        Your resume
      </label>
      {/* A button of the office, and not the browser's, around the field. */}
      <label
        htmlFor={input}
        className={`mt-[5px] flex items-stretch bg-[#e6e6d5] has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-sheet-ink ${failure?.scan ? 'border-3 border-[#6f2a3d]' : 'border-2 border-[#55584a]'} ${pending ? 'cursor-default' : 'cursor-pointer'}`}
      >
        <input
          id={input}
          type="file"
          accept="application/pdf"
          required
          disabled={pending}
          aria-invalid={failure?.scan}
          aria-describedby={about.filter(Boolean).join(' ')}
          onChange={(event) => {
            setFile(event.target.files?.[0] ?? null)
            onChoose()
          }}
          className="sr-only"
        />
        <span
          aria-hidden="true"
          className={`px-4 pt-[9px] pb-2.5 font-bold ${pending ? 'border-r-2 border-dashed border-[#6d7060] text-[#3f4237]' : 'bg-[#7f8878] text-[#0f110c] shadow-[inset_0_3px_0_#98a190,inset_0_-4px_0_#454c40]'}`}
        >
          Choose a file
        </span>
        <span className="min-w-0 px-3.5 py-[9px] wrap-break-word">
          {file ? `${file.name}, ${sizeOf(file.size)}` : 'No file chosen'}
        </span>
      </label>
      <p id={hint} className="mt-1 text-[13px] text-[#3c3f34]">
        Up to 5 MB. Its text has to be text: a scan or a photo cannot be read.
      </p>
    </AskModel>
  )
}

const sizeOf = (bytes: number) =>
  bytes < 1_000_000
    ? `${Math.max(1, Math.round(bytes / 1000))} KB`
    : `${(bytes / 1_000_000).toFixed(1)} MB`
