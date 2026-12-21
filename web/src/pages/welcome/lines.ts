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

/** What the terminal says while leaving is asked, and what the question says would be lost. */
export const LEAVING = {
  words: 'Nothing is stored yet. Leave now and I forget every word of it.',
  forms: 'Nothing is stored yet. Leave now and I forget all 6 forms.',
  search: 'Your resume is saved. This search is not. Leave now and I forget it.',
  /** What a model is reading is paid for already. */
  reading: 'The model is already reading, and the call is charged either way.',
  wrote: (words: number) =>
    `You wrote ${words} ${words === 1 ? 'word' : 'words'}, and nobody has read them yet.`,
  byHand: 'None of the 6 forms is stored until you save the last one.',
  read: 'The model was already paid to read your resume. Leaving loses what it read, and what you corrected.',
  searchLost:
    'The words and the rest of this search are stored only when you save it. Your resume stays.',
}

/** What the terminal advises at each step of the review. */
export const ADVICE = {
  profile: 'The headline is read first. Say what you do, not what you aspire to.',
  experiences:
    "One verb, one technology, one number. 'Helped with the API' does not survive the evaluator.",
  projects: 'Say who uses it, and how many. A project nobody uses still counts as 1 project.',
  education: 'The degree and the date. The evaluator spends even less here. So can we.',
  skills:
    "Anything you list here is something your resume may claim. List what you'd defend out loud.",
  certifications: 'Last form. Add the address where each one can be checked, if it has one.',
}

/** What the terminal says of the review as a whole. */
export const REVIEW = {
  nothingDone: 'One job or one project. I can word almost anything, but not nothing.',
  saving: 'Saving 6 forms as 1 file. This part is fast.',
  saved: 'Saved. Your file now exists. The evaluator has been informed.',
  notSaved: (fields: number) =>
    `Not saved yet. ${fields > 0 ? `Fields to change: ${fields}. ` : ''}I kept the rest.`,
}

/** What the terminal says of a search. */
export const SEARCH = {
  fetching: 'Fetching postings. The first time, the sources take a few seconds.',
  none: 'No postings to count yet. Check sources asks for them again.',
  zero: 'Zero. The filter is exact. Check the spellings.',
  few: (matching: number, total: number) =>
    `${matching} of ${total}. Few, and you can read them all. For more, add a spelling.`,
  many: (matching: number, total: number) =>
    `${matching} of ${total}. The evaluator has seen all of them.`,
  /** With both spellings of backend: the one example that always comes up. */
  spellings:
    "The filter reads 'backend' and 'back-end' as different words. I added both. This is the part I'm for.",
  words: 'One of these words is enough. Every spelling counts as a different word.',
  saved: "File opened. Go. I'll be here, as usual.",
}

/** How many postings the words find, as the terminal sees it. */
export function aboutCount(
  count: { matching: number; total: number } | undefined,
  words: string[],
  fetching: boolean,
): string {
  const both = ['backend', 'back-end'].every((spelling) =>
    words.some((word) => word.toLowerCase() === spelling),
  )
  const otherwise = both ? SEARCH.spellings : SEARCH.words
  if (!count) return otherwise
  const { matching, total } = count
  if (total === 0) return fetching ? SEARCH.fetching : SEARCH.none
  if (matching === 0) return SEARCH.zero
  if (matching >= total / 2) return SEARCH.many(matching, total)
  if (matching <= 25) return SEARCH.few(matching, total)
  return otherwise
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
