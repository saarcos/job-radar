import { useState } from 'react'

import { type ApplicationIn, type JobDetail, postApplication } from './api/client'
import { useSaveApplication, useVersions } from './api/queries'

export type Applying = ReturnType<typeof useApplying>

/**
 * Recording an application to a posting. The button is under the posting, and
 * the resume it says was sent is chosen at its side: this is what they share.
 */
export function useApplying(job: JobDetail, onApplied: () => void) {
  const { data: versions } = useVersions(job.id)
  const { mutate, isPending, error } = useSaveApplication(job.id, (body: ApplicationIn) =>
    postApplication(job.id, body),
  )
  // Undefined until the user chooses: the newest one is the likely one.
  const [chosen, choose] = useState<string>()
  const resume = chosen ?? String(versions?.[0]?.id ?? '')

  return {
    /** The id of the resume, as an option of a select; '' is none. */
    resume,
    choose,
    apply: () =>
      mutate(
        { status: 'applied', resume_version_id: toId(resume), notes: null },
        { onSuccess: onApplied },
      ),
    // Without the versions, it would record that none was sent.
    ready: versions !== undefined && !isPending,
    error,
  }
}

/** The id of the resume chosen; '' is none. */
export const toId = (resume: string) => (resume === '' ? null : Number(resume))
