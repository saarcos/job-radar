import { ApiError, messageOf } from '../../api/client'

/** What the terminal says at each moment of the start. */
export const LINES = {
  greeting:
    "Evening, applicant. A machine will read your resume before any person does. It takes 0.4 seconds. We'll make them count.",
  /** While a way that asks a model is looked at. */
  model: 'I recommend the first two. Conflict of interest: declared.',
  hand: "By hand is free and private. I'm not judging. I'm timing.",
  noKey: "No key found. By hand is available. I'd say 'by choice', but I'd be lying.",
  pdf: "Text only. Scans are photographs, and I don't read photographs.",
  text: "Write it like you're telling a friend, in a hurry. I'll make it sound like you planned it.",
  reading: 'Reading. Under a minute. Your evaluator takes 0.4 s.',
  writing: 'Writing. Under a minute. Your evaluator takes 0.4 s.',
}

/** What it takes to write a resume from: the API refuses less. */
export const MIN_WORDS = 30

/** Words as the API counts them: whatever is between spaces, numbers too. */
export const wordsIn = (text: string) => (text.trim() === '' ? 0 : text.trim().split(/\s+/).length)

/** What could not be done, and who says it. The error itself is always plain. */
export type Failure = {
  /** What the terminal says instead of its line. */
  says: string
  /** The error, in red on the terminal: when it fits there. */
  alarm?: string
  /** The error, on the sheet: when it does not, and for a scan. */
  onSheet?: string
  /** It is a scan: the evaluator has an opinion on that, and sends it. */
  scan?: boolean
}

// What the screen of the terminal holds below its line, in letters.
const FITS = 48

/** Too little was written: it is not sent. */
export const tooShort = (words: number): Failure => ({
  alarm: `That is too little to write a resume from: ${MIN_WORDS} words or more.`,
  says: `You wrote ${words}. A number or a date counts as a word. Nothing was charged.`,
})

/**
 * What a model could not be asked, or could not do.
 *
 * @param otherwise What the terminal says if it has nothing to add.
 */
export function failureOf(error: Error, otherwise: string): Failure {
  const plain = asLine(messageOf(error))
  const code = error instanceof ApiError ? error.code : undefined
  if (code === 'no_text') {
    return {
      scan: true,
      onSheet: plain,
      says: 'That one is a photograph. Export it as text, or tell me in your own words. Nothing was charged.',
    }
  }
  if (code === 'refused_key') {
    return {
      alarm: plain,
      says: 'Check it in .env and run docker compose up -d again. Nothing was charged.',
    }
  }
  // Refused before the model was asked: what was sent is of no use, or there
  // is a resume already. Anything else may have been paid for.
  const unasked = error instanceof ApiError && (error.status === 422 || error.status === 409)
  const says = unasked ? 'Nothing was charged.' : otherwise
  return plain.length > FITS ? { onSheet: plain, says } : { alarm: plain, says }
}

const asLine = (text: string) => (/[.?]$/.test(text) ? text : `${text}.`)
