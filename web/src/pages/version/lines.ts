import type { Content, Issue, ResumeVersionDetail } from '../../api/client'
import { dollars } from '../../format'

const plural = (count: number, one: string) => `${count} ${one}${count === 1 ? '' : 's'}`

const countBullets = ({ experiences, projects }: Content) =>
  [...experiences, ...projects].reduce((count, { bullets }) => count + bullets.length, 0)

/** What the terminal says of the version that is open. */
export function aboutVersion(version: ResumeVersionDetail, writing: boolean): string {
  if (writing) return WRITING
  if (version.sent) {
    return "Sent. I can't touch it, and neither can you. We can write another one."
  }
  const { validation, content, pages } = version
  if (!validation) {
    return "I wrote this before I had a checker. Read it like you don't trust me."
  }
  const { issues } = validation
  const invented = issues.filter(({ severity }) => severity === 'blocking').length
  if (invented > 0) {
    // Edited by hand, it may not be the model's. Nor in why them: it may be the
    // reason that the user gave for it.
    const theirs = issues.some(
      ({ severity, field }) => severity === 'blocking' && field === 'interest',
    )
    const who = version.edited_at || theirs ? 'One of us' : 'I'
    return invented === 1
      ? `1 thing in here is not in your file. ${who} wrote it. It is marked below.`
      : `${invented} things in here are not in your file. ${who} wrote them. They are marked below.`
  }
  const [first] = issues
  if (!first) {
    return `${plural(countBullets(content), 'bullet')}, ${plural(pages, 'page')}, 0 inventions. The evaluator gives it 0.4 s. Give it longer.`
  }
  if (issues.length > 1) return `${issues.length} things to look at. They are marked below.`
  return first.code === 'tech_not_in_job'
    ? '1 thing to look at. It is yours, only maybe not from that job.'
    : '1 thing to look at. It is marked below.'
}

export const WRITING = 'Writing. Under a minute. Your evaluator takes 0.4 s.'

/** What the machine that will read it says meanwhile. */
export function evaluatorSays({ sent, validation }: ResumeVersionDetail, unsaved: boolean): string {
  if (sent) return 'File received.'
  return unsaved || (validation?.issues.length ?? 0) > 0
    ? 'Take your time. I have all night. I always have all night.'
    : 'Waiting.'
}

/** 'a', 'a and b', 'a, b and c'. */
const listed = (words: string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`

/**
 * What the terminal owns up to, next to what the resume says and the facts do not.
 *
 * @param where The field, as it starts a sentence: 'Line 3', 'The summary'.
 * @param issues What blocks in it; at least one.
 * @param edited Whether the user edited the resume by hand.
 */
export function confession(where: string, issues: Issue[], edited: boolean): string {
  // What the facts say of something else cannot be said to be missing from them.
  const missing = issues.filter(({ elsewhere }) => !elsewhere)
  const words = (missing.length > 0 ? missing : issues).flatMap(({ found }) =>
    found ? [`'${found}'`] : [],
  )
  const what =
    words.length === 0
      ? `${where} says something your file doesn't.`
      : `${where} says ${listed(words)}. ${missing.length > 0 ? "Your file doesn't." : 'Your file says it of something else.'}`
  if (edited) return `${what} One of us wrote that.`
  return where.startsWith('Line')
    ? `${what} I'm flagging my own work. Please don't tell the evaluator.`
    : `${what} I wrote that, not you.`
}

/** What the terminal says of a technology that is the user's, but maybe not from there. */
export const benefitOfTheDoubt = (technology: string, there: 'job' | 'project') =>
  `${technology} is yours, so I let it stay. Whether you used it in this ${there}, only you know.`

/** The field with what to change, named as those of the resume are, to link to it. */
export const NOTE = 'note'

/**
 * The instructions the terminal has ready. None asks for a technology or a
 * number that the facts do not have.
 */
export const INSTRUCTIONS = [
  { name: 'Shorter headline', order: 'Make the headline shorter: 5 words at most.' },
  {
    name: 'Fit to one page',
    order: 'Fit it to one page: leave out the bullets that matter least for this posting.',
  },
  { name: 'Less buzzwords', order: 'Use fewer buzzwords: plain verbs, and what was done.' },
  {
    name: 'Lead with what the posting asks first',
    order: 'Put first the bullets about what the posting asks first. Do not change their facts.',
  },
]

export const has = (note: string, order: string) => note.split('\n').includes(order)

/** The note with an instruction in a line of its own, or without it: the rest of it stays. */
export function toggled(note: string, order: string): string {
  if (has(note, order)) {
    return note
      .split('\n')
      .filter((line) => line !== order)
      .join('\n')
  }
  return note === '' || note.endsWith('\n') ? note + order : `${note}\n${order}`
}

/** What regenerating costs with a local model. */
export const FREE = 'Regenerating is free. Rewriting by hand costs you.'

/** What regenerating costs, by what it has cost on average. */
export const priceOf = (average: string) =>
  `Regenerating costs ${Number(average) < 0.01 ? 'less than US$0.01' : `about ${dollars(average)}`}. Rewriting by hand costs you.`
