import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { Scene } from './Scene'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const show = () => render(<Scene statusOf={(job) => job.status} reply={null} />)
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
/** What the gap in the duct says is left. */
const works = () => screen.getByText(/to go$/).textContent
const at = (installed: number) => `${100 - installed}% to go`

describe('the duct', () => {
  test('is almost installed, and then it is at 82% again', () => {
    show()

    for (const [installed, ms] of [
      [82, 8000],
      [86, 2000],
      [91, 2000],
      [95, 2000],
      [98, 2000],
      [99, 5000],
    ] as const) {
      expect(works()).toEqual(at(installed))
      wait(ms - 1)
      expect(works()).toEqual(at(installed))
      wait(1)
    }

    expect(works()).toEqual(at(82))
  })

  test('is not announced as it goes', () => {
    show()

    expect(screen.getByText(/to go$/).closest('[aria-live], [role=status]')).toBeNull()
  })

  test('stays at 82% with reduced motion', () => {
    const query = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }
    vi.stubGlobal('matchMedia', () => query)
    show()

    wait(60_000)

    expect(works()).toEqual(at(82))
  })
})
