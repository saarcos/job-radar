import { screen, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import type { ApplicationStatus, TaskSpend } from '../api/client'
import { application, FakeApi, posting, spend } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'
import { customer } from './customer'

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

/** The amount at the top, whole: its currency is drawn apart. */
const total = async () => (await screen.findByTestId('total')).textContent

const line = (fields: Partial<TaskSpend>): TaskSpend => ({
  task: 'resume',
  model: 'some-model',
  calls: 1,
  unpriced_calls: 0,
  generations: 1,
  tokens_in: 1000,
  tokens_out: 200,
  cost_usd: '0.07',
  local: false,
  ...fields,
})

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

    expect(await total()).toBe('US$0.21')
    expect(screen.getByText('Your investment is valued by the system.')).toBeDefined()
    expect(screen.getByRole('img', { name: /good work/ })).toBeDefined()
    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average resume': 'US$0.07' })
    expect(screen.queryByText(/Not included/)).toBeNull()
  })

  test('has no average resume while there is none', async () => {
    const summaries = { generations: 2, resumes: 0, average_resume_usd: null }
    api.spend = () => ({ body: spend(summaries) })
    renderScreen('/investment')

    expect(await figures('Cost')).toEqual({ Generations: '2' })
  })

  test('is not a zero before the first call', async () => {
    const none = { cost_usd: '0', calls: 0, generations: 0, average_resume_usd: null }
    api.spend = () => ({ body: spend(none) })
    renderScreen('/investment')

    expect(await screen.findByText('No model has been called yet.')).toBeDefined()
    expect(screen.queryByTestId('total')).toBeNull()
    expect(screen.queryByRole('group', { name: 'Cost' })).toBeNull()
    expect(screen.queryByRole('img', { name: /good work/ })).toBeNull()
    expect(screen.queryByText(/^Estimated at/)).toBeNull()
    expect(screen.queryByRole('region', { name: 'By task' })).toBeNull()
  })

  test.each([
    [1, 'Not included: 1 call to a model with no known price.'],
    [2, 'Not included: 2 calls to a model with no known price.'],
  ])('says that %i calls are left out', async (unpriced_calls, notice) => {
    api.spend = () => ({ body: spend({ unpriced_calls, average_resume_usd: null }) })
    renderScreen('/investment')

    expect(await screen.findByText(notice)).toBeDefined()
    expect(await total()).toBe('US$0.21')
    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average resume': 'Unknown' })
  })

  test('is unknown if no call has a price', async () => {
    const unpriced = { cost_usd: '0', unpriced_calls: 3, average_resume_usd: null }
    api.spend = () => ({ body: spend(unpriced) })
    renderScreen('/investment')

    expect(await figures('Cost')).toEqual({ Generations: '3', 'Average resume': 'Unknown' })
    expect(await total()).toBe('Unknown')
    // What is missing comes with no joke.
    expect(screen.queryByText(/valued by the system/)).toBeNull()
  })

  test('is not said to be free if it is under a cent', async () => {
    api.spend = () => ({ body: spend({ cost_usd: '0.004' }) })
    renderScreen('/investment')

    expect(await total()).toBe('Less than US$0.01')
  })
})

describe('the card of a customer', () => {
  test.each([
    [0, { level: 1, paid: 0, left: 10, next: 'returning customer' }],
    [9, { level: 1, paid: 9, left: 1, next: 'returning customer' }],
    // A full card is the first box of the next one.
    [10, { level: 2, paid: 0, left: 10, next: 'valued customer' }],
    [35, { level: 4, paid: 5, left: 5, next: 'preferred customer' }],
    [79, { level: 8, paid: 9, left: 1, next: 'irreplaceable customer' }],
    [117, { level: 12, paid: 7, left: 3, next: 'irreplaceable customer' }],
  ])('after %i generations', (generations, card) => {
    expect(customer(generations)).toEqual(card)
  })

  test('has a stamp for each one, and says what is missing for the next level', async () => {
    api.spend = () => ({ body: spend({ generations: 117 }) })
    renderScreen('/investment')

    expect(await screen.findByText('Level 12')).toBeDefined()
    // Read as one thing, and not as ten.
    const card = screen.getByRole('img', { name: 'Generation card: 7 of 10 paid' })
    expect(card.textContent).toBe('8910')
    expect(
      screen.getByText(
        'You are 3 generations away from your next level: irreplaceable customer.',
      ),
    ).toBeDefined()
  })

  test('speaks of one generation in singular', async () => {
    api.spend = () => ({ body: spend({ generations: 9 }) })
    renderScreen('/investment')

    expect(
      await screen.findByText('You are 1 generation away from your next level: returning customer.'),
    ).toBeDefined()
  })
})

describe('what each task has cost', () => {
  const rows = async () =>
    within(await screen.findByRole('region', { name: 'By task' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => Array.from(row.children, (cell) => cell.textContent))

  test('goes from the dearest to the cheapest, with its model and its average', async () => {
    const by_task = [
      line({ task: 'import', model: 'large', cost_usd: '0.04' }),
      line({ task: 'resume', model: 'large', calls: 2, generations: 2, cost_usd: '0.62' }),
      line({ task: 'summary', model: 'large', cost_usd: '0.02' }),
      line({ task: 'summary', model: 'small', calls: 4, generations: 4, cost_usd: '0.08' }),
    ]
    api.spend = () => ({ body: spend({ by_task }) })
    renderScreen('/investment')

    expect(await rows()).toEqual([
      ['Adapted resumes', 'large', '2', 'US$0.62', 'US$0.31'],
      ['Summaries', 'small', '4', 'US$0.08', 'US$0.02'],
      ['First resume', 'large', '1', 'US$0.04', 'US$0.04'],
      ['Summaries', 'large', '1', 'US$0.02', 'US$0.02'],
    ])
  })

  test('is unknown where a price is missing, and has no average with no generation', async () => {
    const by_task = [
      line({ model: 'failed', generations: 0, cost_usd: '0.30' }),
      line({ model: 'partly', calls: 2, generations: 2, unpriced_calls: 1, cost_usd: '0.20' }),
      line({ model: 'unpriced', unpriced_calls: 1, cost_usd: '0' }),
    ]
    api.spend = () => ({ body: spend({ by_task }) })
    renderScreen('/investment')

    expect(await rows()).toEqual([
      ['Adapted resumes', 'failed', '0', 'US$0.30', 'Unknown'],
      ['Adapted resumes', 'partly', '2', 'US$0.20', 'Unknown'],
      ['Adapted resumes', 'unpriced', '1', 'Unknown', 'Unknown'],
    ])
  })
})

describe('a local model', () => {
  const GAG = 'You saved on the model. Your graphics card was not consulted.'
  const local = line({ model: 'qwen3.5:9b', generations: 12, cost_usd: '0.000000', local: true })

  test('is in the table for nothing, and someone else pays', async () => {
    api.spend = () => ({ body: spend({ by_task: [line({ model: 'large' }), local] }) })
    renderScreen('/investment')

    const table = await screen.findByRole('region', { name: 'By task' })
    expect(within(table).getByRole('row', { name: /qwen3.5:9b/ }).textContent).toBe(
      'Adapted resumesqwen3.5:9b12US$0.00US$0.00',
    )
    expect(within(table).getByText(GAG)).toBeDefined()
  })

  test('is not mentioned to who only uses models that are paid', async () => {
    api.spend = () => ({ body: spend({ by_task: [line({})] }) })
    renderScreen('/investment')

    await screen.findByRole('region', { name: 'By task' })
    expect(screen.queryByText(GAG)).toBeNull()
  })

  test('was called, although nothing was paid', async () => {
    const none = { cost_usd: '0', calls: 0, generations: 0, average_resume_usd: null }
    api.spend = () => ({ body: spend({ ...none, by_task: [local] }) })
    renderScreen('/investment')

    expect(await screen.findByText('Nothing has been paid for yet.')).toBeDefined()
    expect(screen.queryByText('No model has been called yet.')).toBeNull()
  })
})

describe('the recommendation', () => {
  const offer = async () =>
    (await screen.findByRole('region', { name: 'Recommended for you' })).textContent

  test('is a larger model, with what it would have cost', async () => {
    api.spend = () => ({ body: spend({ generations: 23 }) })
    renderScreen('/investment')

    const text = await offer()
    expect(text).toContain('Perhaps it was never you. Perhaps it was the model.')
    // Of the 23, only what a larger model is offered for.
    expect(text).toContain(
      'Your 3 resumes on a larger model: US$0.42. Same resume, better grammar.',
    )
    expect(text).toContain('Estimated: the tokens of those resumes, at the public price of large-model.')
    expect(text).toContain('How to upgrade: change LLM_MODEL in your .env file.')
    expect(text).toContain('Results not included.')
  })

  test('speaks of one resume in singular', async () => {
    api.spend = () => ({ body: spend({ resumes: 1 }) })
    renderScreen('/investment')

    expect(await offer()).toContain('Your 1 resume on a larger model: US$0.42.')
  })

  test('has no figure if no attempt gave a resume', async () => {
    api.spend = () => ({ body: spend({ resumes: 0 }) })
    renderScreen('/investment')

    expect(await offer()).not.toContain('on a larger model')
  })

  test('has no figure if the API has none', async () => {
    const larger_model = { model: 'large-model', cost_usd: null }
    api.spend = () => ({ body: spend({ larger_model }) })
    renderScreen('/investment')

    const text = await offer()
    expect(text).toContain('Perhaps it was the model.')
    expect(text).not.toContain('on a larger model')
    expect(text).toContain('How to upgrade')
  })

  test('blames someone else if there is no larger one', async () => {
    api.spend = () => ({ body: spend({ larger_model: null }) })
    renderScreen('/investment')

    const text = await offer()
    expect(text).toContain('Perhaps it was never the model. Perhaps it was you.')
    expect(text).not.toContain('on a larger model')
    expect(text).not.toContain('How to upgrade')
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
    expect(screen.queryByRole('region', { name: 'Recommended for you' })).toBeNull()
  })

  test('the cost is still there without the applications', async () => {
    api.applications = () => ({ status: 500, body: {} })
    renderScreen('/investment')

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Your applications could not be read. The API answered 500',
    )
    expect(await total()).toBe('US$0.21')
  })
})
