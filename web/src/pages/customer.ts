/** How many generations take a customer to the next level. */
export const A_LEVEL = 10

/** What a customer is called from each level on. Nobody asks for the first. */
const NAMES: readonly (readonly [level: number, name: string])[] = [
  [9, 'irreplaceable customer'],
  [8, 'case study'],
  [7, 'recurring revenue'],
  [6, 'dependent customer'],
  [5, 'preferred customer'],
  [4, 'loyal customer'],
  [3, 'valued customer'],
  [2, 'returning customer'],
]

/** Where so many generations have taken the customer, and what comes next. */
export function customer(generations: number) {
  const level = Math.floor(generations / A_LEVEL) + 1
  const paid = generations % A_LEVEL
  const next = NAMES.find(([from]) => level + 1 >= from)?.[1] ?? ''
  return { level, paid, left: A_LEVEL - paid, next }
}
