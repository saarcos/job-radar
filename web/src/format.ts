import type { ApplicationStatus, JobSummary, Language, ResumeVersion } from './api/client'

/** The languages a resume can be in, in the order they are offered. */
export const LANGUAGES: Record<Language, string> = { en: 'English', es: 'Spanish' }

/** How an application can be going, in the order it usually goes. */
export const APPLICATION_STATUSES: Record<ApplicationStatus, string> = {
  applied: 'Applied',
  screening: 'Screening',
  interview: 'Interview',
  offer: 'Offer',
  rejected: 'Rejected',
  ghosted: 'Ghosted',
}

const SOURCES: Record<string, string> = {
  ashby: 'Ashby',
  getonboard: 'Get on Board',
  greenhouse: 'Greenhouse',
  himalayas: 'Himalayas',
  weworkremotely: 'We Work Remotely',
  linkedin: 'LinkedIn',
}

/** A source's own value as words: 'semi_senior' is 'semi senior'. */
export const words = (value: string) => value.replaceAll('_', ' ')

export const day = (date: string) =>
  new Date(date).toLocaleDateString('en', { dateStyle: 'medium' })

/** The time of day, such as '00:41'. */
export const clock = (time: number) =>
  new Date(time).toLocaleTimeString('en-GB', { timeStyle: 'short' })

const USD = new Intl.NumberFormat('en', { style: 'currency', currency: 'USD' })

/** An amount as the API sends it. With US: a '$' alone is a peso in many countries. */
export function dollars(amount: string): string {
  const value = Number(amount)
  // Rounded, it would look free.
  return value > 0 && value < 0.01 ? 'Less than US$0.01' : `US${USD.format(value)}`
}

/** With its id: two of the same day and language are told apart. */
export const versionName = ({ id, language, created_at }: ResumeVersion) =>
  `Version ${id}, ${LANGUAGES[language]}, ${day(created_at)}`

/** The whole days since a date; none if it is ahead of `now`. */
export const daysSince = (date: string, now: number): number =>
  Math.max(0, Math.floor((now - Date.parse(date)) / 86_400_000))

/**
 * How worn the paper of an application with no reply is, from 0 to 1: whole the
 * first three days, and beyond reading after two months.
 */
export const wear = (days: number): number => Math.min(Math.max(days - 3, 0) / 62, 1)

const ONES = [
  ...['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'],
  ...['eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen'],
  'nineteen',
]
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety']

/** A count as words, such as 'twenty-one'; in figures from 100 on. */
export function inWords(count: number): string {
  if (count >= 100) return String(count)
  const ones = count % 10
  return (
    ONES[count] ?? `${TENS[Math.floor(count / 10)]}${ones > 0 ? `-${ONES[ones]}` : ''}`
  )
}

/** A text as the start of a sentence. */
export const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

/** The words of a text in Markdown: its marks stand alone, and are not words. */
export const wordCount = (markdown: string): number =>
  markdown.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length

export const sourceName = (slug: string) => SOURCES[slug] ?? slug

/**
 * How long before `now` something happened: '5 min', '2 h', '3 d'.
 *
 * Takes `now` so that a component shows the age its data had when it arrived,
 * and not a different one in each render.
 */
export function age(date: string, now: number): string {
  // Get on Board dates some postings a couple of hours ahead.
  const minutes = Math.max(0, Math.floor((now - Date.parse(date)) / 60_000))
  if (minutes < 60) return `${minutes} min`
  if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} h`
  return `${Math.floor(minutes / (60 * 24))} d`
}

/** Whether a posting takes the user's country, as far as it says. */
export function placeText({ verdict, places }: NonNullable<JobSummary['place']>): string {
  if (verdict === 'open') return 'Open to you'
  return `${verdict === 'no' ? 'Says no' : 'Maybe only'}: ${places.join(', ')}`
}
