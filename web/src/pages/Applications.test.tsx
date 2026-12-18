import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import { application, FakeApi, posting } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

/** Each row of the table, as the text of its cells. */
async function rows(): Promise<(string | null)[][]> {
  const table = await screen.findByRole('table', { name: 'Applications' })
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) => within(row).getAllByRole('cell').map((cell) => cell.textContent))
}

describe('the applications', () => {
  beforeEach(() => {
    api.jobs = [
      posting({
        id: 1,
        title: 'Data Engineer',
        company: 'Initech',
        is_open: false,
        application: application({
          id: 11,
          status: 'interview',
          applied_at: '2026-12-10T15:00:00Z',
        }),
      }),
      posting({ id: 2, title: 'Not applied to' }),
      posting({
        id: 3,
        title: 'Backend Engineer',
        company: 'Globex',
        application: application({
          id: 12,
          job_posting_id: 3,
          resume_version_id: 7,
          applied_at: '2026-12-18T15:00:00Z',
        }),
      }),
    ]
  })

  test('are listed the latest first, those of closed postings too', async () => {
    renderScreen('/applications')

    expect(await rows()).toEqual([
      ['Backend Engineer', 'Globex', 'Applied', 'Dec 18, 2026', 'Version 7'],
      ['Data Engineer Closed', 'Initech', 'Interview', 'Dec 10, 2026', 'Not recorded'],
    ])
  })

  test('open their posting, and the resume that was sent', async () => {
    const { user, currentAddress } = renderScreen('/applications')

    const resume = await screen.findByRole('link', { name: 'Version 7' })
    expect(resume.getAttribute('href')).toBe('/resume-versions/7')
    await user.click(screen.getByRole('link', { name: 'Data Engineer' }))

    expect(currentAddress()).toBe('/jobs/1')
    expect(await screen.findByRole('combobox', { name: 'Status' })).toHaveProperty(
      'value',
      'interview',
    )
  })

  test('show what was just changed in one of them', async () => {
    const { user } = renderScreen('/applications')
    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Status' }), 'Offer')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')

    await user.click(screen.getByRole('link', { name: 'Applications' }))

    await waitFor(async () => expect((await rows())[0]?.[2]).toBe('Offer'))
  })
})

test('with none, it says how to add one', async () => {
  renderScreen('/applications')

  expect(
    await screen.findByText('No applications yet. Open a posting and press Mark as applied.'),
  ).toBeDefined()
})

test('it shows why they could not load', async () => {
  api.applications = () => ({ status: 500, body: {} })
  renderScreen('/applications')

  expect((await screen.findByRole('alert')).textContent).toBe('The API answered 500')
})
