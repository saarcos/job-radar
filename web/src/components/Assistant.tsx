import type { ApplicationStatus } from '../api/client'
import { useJob, useVersions } from '../api/queries'
import type { Marks } from '../marks'

const APPLIED: Record<ApplicationStatus, string> = {
  applied: 'Noted. They will like how I sound.',
  screening: 'I think it recognized me.',
  interview: 'This time you will have to speak.',
  offer: 'You are welcome.',
  rejected: 'Rejected. Shall I write another?',
  ghosted: 'I can keep writing.',
}

type Props = { id: number; statusOf: Marks['statusOf'] }

/** What the machine that writes for the user thinks of the open posting. */
export function Assistant({ id, statusOf }: Props) {
  const { data: job } = useJob(id)
  const { data: versions } = useVersions(id)

  if (!job || !versions) return null
  if (job.application) return APPLIED[job.application.status]
  if (statusOf(job) === 'dismissed') return 'Fine. I will write for the next one.'
  return versions.length > 0
    ? 'Draft ready. It sounds human now.'
    : 'No draft yet. Shall I write one?'
}
