import type { ApplicationStatus } from './api/client'

export type Outcome = 'Waiting' | 'Answered' | 'Ignored'

/**
 * Where each application is counted, by how it is going now. It is ignored only
 * once the user says so: nothing gives up on one by itself.
 */
export const OUTCOMES: Record<ApplicationStatus, Outcome> = {
  applied: 'Waiting',
  screening: 'Answered',
  interview: 'Answered',
  offer: 'Answered',
  rejected: 'Answered',
  ghosted: 'Ignored',
}
