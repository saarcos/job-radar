import type { ApplicationStatus } from './api/client'

type Line = {
  says: string
  ms: number
  alarm?: true
}

/** What the evaluator says on its own, over and over, and for how long. */
export const SCRIPT: readonly [Line, ...Line[]] = [
  { says: 'File evaluated in 0.4 seconds.', ms: 7000 },
  { says: 'Result: rejected.', ms: 6000 },
  { says: 'Reviewing the result.', ms: 5000 },
  { says: 'Result: approved.', ms: 6000 },
  { says: 'ERROR: unexpected approval.', ms: 5000, alarm: true },
  { says: 'Correcting the error.', ms: 2000 },
]

/** What it answers to what the user does. Then it starts over: nothing has changed. */
export const REPLIES: Record<ApplicationStatus | 'dismissed' | 'removed', string> = {
  applied: 'Document received. Nothing has changed.',
  screening: 'Your file is being read by a machine.',
  interview: 'A person was involved. It will be corrected.',
  offer: 'This outcome is under review.',
  rejected: 'Rejection confirmed. It was already written.',
  ghosted: 'No reply is the reply.',
  dismissed: 'Dismissal recorded. The outcome is the same.',
  removed: 'Posting removed. It was never here.',
}

export const REPLY_MS = 6000

/** An object, and not its text: the same reply can be given twice in a row. */
export type Reply = { says: string }
