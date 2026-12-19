import type { Location } from 'react-router'

import type { Facts, SkillIn } from './api/client'

/**
 * Something in a list being edited. The key is the screen's own: what is new
 * has no id yet, and a bullet gets another one every time it is saved.
 */
export type Row<T> = T & { key: number }

let lastKey = 0
export const toRow = <T>(value: T): Row<T> => ({ ...value, key: ++lastKey })

/** The list with one of its items in another place. */
export function moved<T>(list: readonly T[], from: number, to: number): T[] {
  const item = list[from]
  return item === undefined ? [...list] : list.toSpliced(from, 1).toSpliced(to, 0, item)
}

/** What the API stores for an input that can be left empty. */
export const orNull = (text: string) => (text.trim() === '' ? null : text)

/**
 * The items of a list written with commas, or one per line.
 *
 * A comma inside parentheses is part of its item: 'English (work, 2 years)'.
 */
export const splitList = (text: string): string[] =>
  text
    .split(/[,\n](?![^(]*\))/)
    .map((item) => item.trim())
    .filter((item) => item !== '')

/** The names of the skills under each title, in the order the titles first appear. */
export function groupSkills(skills: readonly SkillIn[]): { category: string; names: string[] }[] {
  const groups = new Map<string, string[]>()
  for (const { category, name } of skills) {
    groups.set(category, [...(groups.get(category) ?? []), name])
  }
  return [...groups].map(([category, names]) => ({ category, names }))
}

/** What a bullet starts with in a document. A space has to follow: -30% is a number. */
const MARKER = /^\s*[•·▪◦‣*–-]\s+/

/** The bullets of a text copied from a document. */
export function bulletsFrom(text: string): string[] {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== '')
  // A PDF cuts a long bullet in several lines, and only the first has a marker.
  const marked = lines.some((line) => MARKER.test(line))
  const bullets: string[] = []
  for (const line of lines) {
    if (marked && !MARKER.test(line) && bullets.length > 0) {
      bullets.push(`${bullets.pop()} ${line.trim()}`)
    } else {
      bullets.push(line.replace(MARKER, '').trim())
    }
  }
  return bullets
}

/** Whether the user has written nothing about themselves. */
export const isEmpty = ({ profile, ...lists }: Facts): boolean =>
  profile === null && Object.values(lists).every((items) => items.length === 0)

/**
 * Which form there is at an address. Going to another one loses its draft.
 *
 * A new item is at .../new until it is stored, and then at its own address
 * with the same form, which that navigation carries in its state. Every other
 * time that .../new is opened, it is another form.
 */
export const formAt = ({ pathname, state, key }: Location): string =>
  state?.form ?? (pathname.endsWith('/new') ? key : pathname)
