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
