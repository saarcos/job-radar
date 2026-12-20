import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { type Reply, REPLIES } from '../evaluator'
import { Evaluator } from './Evaluator'

beforeEach(() => {
  vi.useFakeTimers()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))
const says = () => screen.getByTestId('evaluator-line').textContent
/** What a screen reader is told without asking. */
const announced = () => screen.getByRole('status').textContent
const applied = (): Reply => ({ says: REPLIES.applied })

describe('the evaluator', () => {
  test('goes through its lines, each for its time, and starts over', () => {
    render(<Evaluator reply={null} />)
    const script: [string, number][] = [
      ['File evaluated in 0.4 seconds.', 7000],
      ['Result: rejected.', 6000],
      ['Reviewing the result.', 5000],
      ['Result: approved.', 6000],
      ['ERROR: unexpected approval.', 5000],
      ['Correcting the error.', 2000],
    ]

    for (const [line, ms] of script) {
      expect(says()).toBe(line)
      wait(ms - 1)
      expect(says()).toBe(line)
      wait(1)
    }

    expect(says()).toBe('File evaluated in 0.4 seconds.')
  })

  test('replies for six seconds, and then starts over', () => {
    const { rerender } = render(<Evaluator reply={null} />)
    wait(7000)

    rerender(<Evaluator reply={applied()} />)

    expect(says()).toBe('Document received. Nothing has changed.')
    wait(5999)
    expect(says()).toBe('Document received. Nothing has changed.')
    wait(1)
    expect(says()).toBe('File evaluated in 0.4 seconds.')
    wait(7000)
    expect(says()).toBe('Result: rejected.')
  })

  test('gives the same reply its whole time when it is given again', () => {
    const { rerender } = render(<Evaluator reply={applied()} />)
    wait(4000)

    rerender(<Evaluator reply={applied()} />)
    wait(5999)

    expect(says()).toBe('Document received. Nothing has changed.')
  })

  test('is not announced on its own, only when it replies', () => {
    const { rerender } = render(<Evaluator reply={null} />)
    for (let second = 0; second < 31; second++) {
      expect(announced()).toBe('')
      wait(1000)
    }

    rerender(<Evaluator reply={applied()} />)

    expect(announced()).toBe('Document received. Nothing has changed.')
  })

  describe('with reduced motion', () => {
    beforeEach(() => {
      const query = { matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }
      vi.stubGlobal('matchMedia', () => query)
    })

    test('stays on its first line, and still replies', () => {
      const { rerender } = render(<Evaluator reply={null} />)
      wait(60_000)
      expect(says()).toBe('File evaluated in 0.4 seconds.')

      rerender(<Evaluator reply={applied()} />)

      expect(says()).toBe('Document received. Nothing has changed.')
      wait(60_000)
      expect(says()).toBe('File evaluated in 0.4 seconds.')
    })
  })

  test('names the posting it evaluates', () => {
    const { rerender } = render(<Evaluator reply={null} />)
    expect(screen.getByText('system://window-07')).toBeDefined()

    rerender(<Evaluator reply={null} posting="412" />)

    expect(screen.getByText('system://window-07/jr-412')).toBeDefined()
  })
})
