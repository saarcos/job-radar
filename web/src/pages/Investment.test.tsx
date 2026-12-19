import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import type { ApplicationStatus } from '../api/client'
import { application, FakeApi, posting, spend } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

/** The figures of a group, by their name. */
async function figures(name: string) {
  const group = await screen.findByRole('group', { name })
  return Object.fromEntries(
    within(group)
      .getAllByRole('term')
      .map((term) => [term.textContent, term.nextElementSibling?.textContent]),
  )
}

const appliedWith = (...statuses: ApplicationStatus[]) =>
  statuses.map((status, index) =>
    posting({ id: index + 1, application: application({ id: index + 1, status }) }),
  )

test('it is a page of the main menu', async () => {
  const { user, currentAddress } = renderScreen('/applications')
  const menu = () => within(screen.getByRole('navigation', { name: 'Main' }))

  await user.click(menu().getByRole('link', { name: 'Investment' }))

  expect(currentAddress()).toBe('/investment')
  expect(await screen.findByRole('heading', { name: 'Investment' })).toBeDefined()
  expect(menu().getByRole('link', { current: 'page' }).textContent).toBe('Investment')
})

describe('what the model has cost', () => {
  test('is the total, the generations it paid for and what each one took', async () => {
    renderScreen('/investment')

    expect(await screen.findByText('US$0.21')).toBeDefined()
    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average cost': 'US$0.07' })
    expect(screen.queryByText(/Not included/)).toBeNull()
  })

  test('is not a zero before the first call', async () => {
    const none = { cost_usd: '0', calls: 0, generations: 0, average_cost_usd: null }
    api.spend = () => ({ body: spend(none) })
    renderScreen('/investment')

    expect(await screen.findByText('No model has been called yet.')).toBeDefined()
    expect(screen.queryByText('US$0.00')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Cost' })).toBeNull()
  })

  test.each([
    [1, 'Not included: 1 call to a model with no known price.'],
    [2, 'Not included: 2 calls to a model with no known price.'],
  ])('says that %i calls are left out', async (unpriced_calls, notice) => {
    api.spend = () => ({ body: spend({ unpriced_calls, average_cost_usd: null }) })
    renderScreen('/investment')

    expect(await screen.findByText(notice)).toBeDefined()
    expect(screen.getByText('US$0.21')).toBeDefined()
    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average cost': 'Unknown' })
  })

  test('is unknown if no call has a price', async () => {
    const unpriced = { cost_usd: '0', unpriced_calls: 3, average_cost_usd: null }
    api.spend = () => ({ body: spend(unpriced) })
    renderScreen('/investment')

    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average cost': 'Unknown' })
    expect(screen.getAllByText('Unknown')).toHaveLength(2)
    expect(screen.queryByText('US$0.00')).toBeNull()
  })
})

describe('the application summary', () => {
  test('has every application in one place and only one', async () => {
    api.jobs = [
      posting({ id: 99 }),
      ...appliedWith('applied', 'applied', 'screening', 'interview', 'offer', 'rejected', 'ghosted'),
    ]
    renderScreen('/investment')

    expect(await figures('Application summary')).toEqual({
      Sent: '7',
      Waiting: '2',
      Answered: '4',
      Ignored: '1',
    })
  })

  test('starts at zero', async () => {
    renderScreen('/investment')

    expect(await figures('Application summary')).toEqual({
      Sent: '0',
      Waiting: '0',
      Answered: '0',
      Ignored: '0',
    })
  })
})

describe('when one of the two could not load', () => {
  test('the applications are still there without the cost', async () => {
    api.spend = () => ({ status: 500, body: {} })
    renderScreen('/investment')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'The cost could not be read. The API answered 500',
    )
    expect(await figures('Application summary')).toHaveProperty('Sent', '0')
  })

  test('the cost is still there without the applications', async () => {
    api.applications = () => ({ status: 500, body: {} })
    renderScreen('/investment')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Your applications could not be read. The API answered 500',
    )
    expect(await screen.findByText('US$0.21')).toBeDefined()
  })
})
