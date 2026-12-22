import { expect, test } from 'vitest'

import { daysSince, dollars, wear, wordCount } from './format'

test.each([
  ['0.208744', 'US$0.21'],
  ['1234.5', 'US$1,234.50'],
  ['0.01', 'US$0.01'],
  // Not US$0.00: it was not free.
  ['0.009999', 'Less than US$0.01'],
  ['0', 'US$0.00'],
])('%s is shown as %s', (amount, shown) => {
  expect(dollars(amount)).toBe(shown)
})

test.each([
  ['2026-12-19T11:00:00Z', 0],
  ['2026-12-18T12:00:01Z', 0],
  ['2026-12-18T12:00:00Z', 1],
  ['2026-11-26T09:00:00Z', 23],
  // Get on Board dates some postings a couple of hours ahead.
  ['2026-12-19T14:00:00Z', 0],
])('since %s there have been %i days', (date, days) => {
  expect(daysSince(date, Date.parse('2026-12-19T12:00:00Z'))).toBe(days)
})

test.each([
  [0, 0],
  [3, 0],
  [34, 0.5],
  [65, 1],
  [400, 1],
])('after %i days with no reply, the paper is worn by %d', (days, worn) => {
  expect(wear(days)).toBe(worn)
})

test.each([
  ['We build our API with Python.', 6],
  ['## You will\n\n- write Python\n- review code', 6],
  ['Años de experiencia: 3 – 5', 5],
  ['', 0],
])('%j has its words counted, and not its marks', (markdown, words) => {
  expect(wordCount(markdown)).toBe(words)
})
