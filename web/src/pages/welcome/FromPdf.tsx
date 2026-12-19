import { useState } from 'react'

import { type FactsDraft, postPdf } from '../../api/client'
import { AskModel } from './AskModel'

type Props = { onDraft: (draft: FactsDraft) => void; onBack: () => void }

/** A resume the user already has. */
export function FromPdf({ onDraft, onBack }: Props) {
  const [file, setFile] = useState<File | null>(null)
  return (
    <AskModel
      title="Import a PDF"
      sent="Its text, with your name, email and phone, is"
      action={{ label: 'Read my resume', pending: 'Reading' }}
      // The field is required, so there is one.
      ask={() => postPdf(file!)}
      onDraft={onDraft}
      onBack={onBack}
    >
      <label className="block text-sm font-medium">
        Your resume
        <input
          type="file"
          accept="application/pdf"
          required
          onChange={(event) => setFile(event.target.files?.[0] ?? null)}
          className="mt-1 block w-full rounded border border-muted/50 bg-white px-3 py-2 font-normal"
        />
      </label>
      <p className="text-sm text-muted">
        Up to 5 MB. Its text has to be text: a scan or a photo cannot be read.
      </p>
    </AskModel>
  )
}
