import type { ApplicationSummary } from '../../api/client'
import { capital, inWords } from '../../format'
import { OUTCOMES } from '../../outcomes'

/** How long the evaluator takes with each application, in seconds. */
export const SECONDS = 0.4

/** What the terminal says while the folder is closed. */
export const LOOKING = 'They are looking for the folder. It was read, so nobody knows where it is.'
export const LOST = 'The folder is not where I left it. Try again.'

/** What it says of what was sent. That the replies are late, only if one is missing. */
export function tally(applications: ApplicationSummary[]): string {
  const sent = applications.length
  if (sent === 0) return 'Empty. Nothing to ignore yet.'
  const answered = applications.every(({ status }) => OUTCOMES[status] === 'Answered')
  if (sent === 1) {
    return `One sent. The evaluator needed ${SECONDS} seconds for it. ${
      answered ? 'So did the reply.' : 'The reply is taking longer.'
    }`
  }
  return `${capital(inWords(sent))} sent. The evaluator needed ${(sent * SECONDS).toFixed(1)} seconds for all of them. ${
    answered ? 'So did the replies.' : 'The replies are taking longer.'
  }`
}
