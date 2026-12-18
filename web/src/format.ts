import type { Language } from './api/client'

/** The languages a resume can be in, in the order they are offered. */
export const LANGUAGES: Record<Language, string> = { en: 'English', es: 'Spanish' }

const SOURCES: Record<string, string> = {
  getonboard: 'Get on Board',
  weworkremotely: 'We Work Remotely',
}

/** A source's own value as words: 'semi_senior' is 'semi senior'. */
export const words = (value: string) => value.replaceAll('_', ' ')

export const day = (date: string) =>
  new Date(date).toLocaleDateString('en', { dateStyle: 'medium' })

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
