import { expect, test } from 'vitest'

import { dollars } from './format'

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
