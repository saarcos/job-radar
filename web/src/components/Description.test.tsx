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

/** What is highlighted, each piece on its own. */
function marked(text: string, ...quotes: string[]) {
  const { container } = render(<Description text={text} quotes={quotes} />)
  return [...container.querySelectorAll('mark')].map((mark) => mark.textContent)
}

test.each([
  ['a whole paragraph', 'US based applicants only', ['US based applicants only'], undefined],
  ['part of one', 'Hi. You have 5+ years of Go. Bye.', ['You have 5+ years of Go.'], undefined],
  ['an item of a list', '- Python\n- 5+ years of Go', ['5+ years of Go'], undefined],
  ['a numbered item', '1. 5+ years of Go', ['5+ years of Go'], '1. 5+ years of Go'],
  ['with the marks of Markdown', 'Now: **5+ years** of Go', ['5+ years', ' of Go'], '5+ years of Go'],
  ['with escaped signs', '5\\+ years of Go\\_lang', ['5+ years of Go_lang'], '5+ years of Golang'],
  ['over two lines', '5+ years\nof Go', ['5+ years\nof Go'], '5+ years of Go'],
  ['cut at both ends', 'We want 5+ years of Go and more', ['5+ years of Go'], '… 5+ years of Go …'],
  ['said twice', '- 5+ years\n- 5+ years', ['5+ years', '5+ years'], '5+ years'],
])('highlights a sentence that is %s', (_, text, expected, quote) => {
  expect(marked(text, quote ?? expected.join(''))).toEqual(expected)
})

test('highlights nothing across two blocks, nor what is not there', () => {
  expect(marked('- 5+ years\n- of Go', '5+ years of Go', 'Remote', '')).toEqual([])
})

test('highlighting changes no word', () => {
  const text = 'Hi. **5+ years** of Go, or 3+ years of Rust.'
  const { container } = render(
    <Description text={text} quotes={['5+ years of Go, or 3+', '3+ years of Rust.']} />,
  )

  expect(container.textContent).toBe('Hi. 5+ years of Go, or 3+ years of Rust.')
})
