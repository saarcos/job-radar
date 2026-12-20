import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'

import { Description } from './Description'

// A source's HTML loses its links on the way in, but a company can write these.
test.each([
  ['[Apply here](https://evil.example/x)', 'Apply here'],
  ['Apply at <https://evil.example/x>', 'Apply at https://evil.example/x'],
  ['[Apply][1]\n\n[1]: https://evil.example/x', 'Apply'],
])('a link written in a description is only its text: %s', (text, shown) => {
  render(<Description text={text} />)

  screen.getByText(shown)
  expect(screen.queryByRole('link')).toBeNull()
})

test('an image written in a description is not fetched', () => {
  const { container } = render(<Description text="Us: ![our office](https://evil.example/x.png)" />)

  screen.getByText('Us:')
  expect(container.querySelector('img')).toBeNull()
})
