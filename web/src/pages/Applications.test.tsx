import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import { application, FakeApi, posting } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()

/** An application to a posting of its own, with the same id. */
const sent = (
  id: number,
  title: string,
  fields: Parameters<typeof application>[0],
  about: { is_open?: boolean } = {},
) =>
  posting({
    id,
    title,
    ...about,
    application: application({ id: 10 + id, job_posting_id: id, ...fields }),
  })

const tab = (name: string) => screen.findByRole('tab', { name: new RegExp(`^${name}`) })
const openTab = () => screen.getByRole('tab', { selected: true }).textContent
/** The sheets of the open tab, from the top. */
const sheets = async () => within(await screen.findByRole('list')).getAllByRole('listitem')
const titles = async () =>
  (await sheets()).map((sheet) => within(sheet).getByRole('heading').textContent)

describe('the applications', () => {
  beforeEach(() => {
    api.jobs = [
      sent(1, 'Data Engineer', { status: 'interview', applied_at: daysAgo(9) }, { is_open: false }),
      posting({ id: 2, title: 'Not applied to' }),
      sent(3, 'Backend Engineer', { resume_version_id: 7, applied_at: '2026-12-18T15:00:00Z' }),
      sent(4, 'Django Developer', { status: 'screening', applied_at: daysAgo(2) }),
      sent(5, 'Older', { status: 'applied', applied_at: '2026-11-02T15:00:00Z' }),
      sent(6, 'Quiet', { status: 'ghosted', applied_at: daysAgo(70) }),
      sent(7, 'Offered', { status: 'offer', applied_at: daysAgo(30) }),
      sent(8, 'Refused', { status: 'rejected', applied_at: daysAgo(31) }),
    ]
  })

  test('are in a tab for each thing that became of them, the latest first', async () => {
    const { user } = renderScreen('/applications')

    expect(await titles()).toEqual(['Backend Engineer', 'Older'])
    expect(screen.getAllByRole('tab').map(({ textContent }) => textContent)).toEqual([
      'Waiting2',
      'Answered4',
      'Ignored1',
    ])
    expect(screen.getByText('7 sent')).toBeDefined()

    await user.click(await tab('Answered'))
    expect(await titles()).toEqual(['Django Developer', 'Data Engineer', 'Offered', 'Refused'])

    await user.click(await tab('Ignored'))
    expect(await titles()).toEqual(['Quiet'])
  })

  test('say what was sent, when, and how it is going', async () => {
    renderScreen('/applications')

    const [first, second] = await sheets()
    expect(within(first!).getByText('Dec 18, 2026')).toBeDefined()
    expect(within(first!).getByRole('img', { name: 'Stamp: applied' })).toBeDefined()
    expect(within(first!).getByRole('link', { name: 'Version 7' }).getAttribute('href')).toBe(
      '/resume-versions/7',
    )
    expect(within(first!).queryByText('Closed')).toBeNull()
    expect(within(second!).getByText('Not recorded')).toBeDefined()
  })

  test.each([
    ['applied', 'waiting', 'applied', 'Read in 0.4 s · Waiting 1 day'],
    ['screening', 'answered', 'screening', 'Read in 0.4 s'],
    ['interview', 'answered', 'interview', 'Read in 0.4 s'],
    ['offer', 'answered', 'offer', 'Read in 0.4 s'],
    ['rejected', 'answered', 'rejected automatically', 'Read in 0.4 s'],
    ['ghosted', 'ignored', 'ghosted', 'Read in 0.4 s · Waiting 1 day'],
  ] as const)('that are %s are %s, and stamped', async (status, address, stamp, read) => {
    api.jobs = [sent(1, 'Only', { status, applied_at: daysAgo(1) }, { is_open: false })]
    renderScreen(`/applications?tab=${address}`)

    const [sheet] = await sheets()
    expect(within(sheet!).getByRole('img', { name: `Stamp: ${stamp}` })).toBeDefined()
    expect(within(sheet!).getByText(read)).toBeDefined()
    expect(within(sheet!).getByText('Closed')).toBeDefined()
  })

  test('wear out with the days, until there is an answer', async () => {
    api.jobs = [
      sent(1, 'New', { applied_at: daysAgo(3) }),
      sent(2, 'Old', { applied_at: daysAgo(65) }),
      sent(3, 'Answered', { status: 'offer', applied_at: daysAgo(65) }),
    ]
    const { user } = renderScreen('/applications')
    const worn = async () =>
      (await sheets()).map((sheet) => sheet.style.getPropertyValue('--worn'))

    expect(await worn()).toEqual(['0', '1'])
    await user.click(await tab('Answered'))
    expect(await worn()).toEqual(['0'])
  })

  test('are still in the same tab when coming back from a posting', async () => {
    const { user, currentAddress, goBack } = renderScreen('/applications')
    await user.click(await tab('Ignored'))
    await user.click(await tab('Answered'))

    await user.click(screen.getByRole('link', { name: 'Data Engineer' }))
    expect(currentAddress()).toBe('/jobs/1')
    expect(await screen.findByRole('combobox', { name: 'Status' })).toHaveProperty(
      'value',
      'interview',
    )
    await goBack()

    expect(currentAddress()).toBe('/applications?tab=answered')
    expect(await titles()).toContain('Data Engineer')
  })

  test('move to another tab when their status changes', async () => {
    const { user } = renderScreen('/applications')
    await user.click(await screen.findByRole('link', { name: 'Backend Engineer' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Status' }), 'Offer')
    await user.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')

    await user.click(screen.getByRole('link', { name: 'Applications' }))

    await waitFor(async () => expect(await titles()).toEqual(['Older']))
    expect((await tab('Answered')).textContent).toBe('Answered5')
  })
})

describe('at the window', () => {
  const terminal = () =>
    within(screen.getByRole('region', { name: 'Your terminal says' })).getByRole('status')
      .textContent
  const glass = () => screen.getByRole('img', { name: /^Behind the glass/ }).getAttribute('aria-label')
  const late = { status: 'applied', applied_at: daysAgo(5) } as const
  const answered = { status: 'rejected', applied_at: daysAgo(5) } as const

  test.each([
    [[late], 'One sent. The evaluator needed 0.4 seconds for it. The reply is taking longer.'],
    [[answered], 'One sent. The evaluator needed 0.4 seconds for it. So did the reply.'],
    [
      [late, answered, answered],
      'Three sent. The evaluator needed 1.2 seconds for all of them. The replies are taking longer.',
    ],
    [
      [answered, { ...late, status: 'ghosted' }],
      'Two sent. The evaluator needed 0.8 seconds for all of them. The replies are taking longer.',
    ],
    [
      [answered, answered],
      'Two sent. The evaluator needed 0.8 seconds for all of them. So did the replies.',
    ],
  ] as const)('the terminal counts %j', async (all, says) => {
    api.jobs = all.map((fields, index) => sent(index + 1, `Posting ${index + 1}`, fields))
    renderScreen('/applications')

    await screen.findByText(`${all.length} sent`)
    expect(terminal()).toBe(says)
    expect(glass()).toContain('sheets go by on a belt')
    expect(screen.getByTestId('evaluator-line').textContent).toBe('Next.')
  })

  test('there is nothing to stamp with none', async () => {
    renderScreen('/applications')

    await screen.findByText('0 sent')
    expect(terminal()).toBe('Empty. Nothing to ignore yet.')
    expect(glass()).toContain('The belt in front of it is empty.')
  })

  test('the terminal says that they could not be found', async () => {
    api.applications = () => ({ status: 500, body: {} })
    renderScreen('/applications')

    await screen.findByRole('alert')
    expect(terminal()).toBe('The folder is not where I left it. Try again.')
    expect(glass()).toContain('The belt in front of it is empty.')
  })
})

describe('the tabs', () => {
  beforeEach(() => {
    api.jobs = [sent(1, 'Only', { applied_at: daysAgo(1) })]
  })

  test('are walked with the keyboard', async () => {
    const { user, currentAddress } = renderScreen('/applications')
    await user.click(await tab('Waiting'))

    const walked = []
    for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowLeft', 'Home', 'End']) {
      await user.keyboard(`{${key}}`)
      expect(document.activeElement?.textContent).toBe(openTab())
      walked.push(openTab())
    }

    expect(walked).toEqual([
      'Answered0',
      'Ignored0',
      'Waiting1',
      'Ignored0',
      'Waiting1',
      'Ignored0',
    ])
    expect(currentAddress()).toBe('/applications?tab=ignored')
  })

  test.each([
    ['', 'Waiting1'],
    ['?tab=ignored', 'Ignored0'],
    ['?tab=lost', 'Waiting1'],
  ])('with %j in the address, open %s', async (search, name) => {
    renderScreen(`/applications${search}`)

    await screen.findByText('1 sent')
    expect(openTab()).toBe(name)
  })

  test('say so when they are empty', async () => {
    api.jobs = [sent(1, 'Only', { status: 'offer', applied_at: daysAgo(1) })]
    const { user } = renderScreen('/applications')

    expect(await screen.findByText('Nothing is waiting.')).toBeDefined()
    await user.click(await tab('Ignored'))
    expect(screen.getByText('None marked as ghosted.')).toBeDefined()
  })

  test('say that nobody replied', async () => {
    renderScreen('/applications?tab=answered')

    expect(await screen.findByText('No replies yet.')).toBeDefined()
  })
})

test('with none, it says how to add one', async () => {
  const { user, currentAddress } = renderScreen('/applications')

  const link = await screen.findByRole('link', { name: 'Open a posting' })
  expect(link.closest('p')?.textContent).toBe(
    'No applications yet. Open a posting and press Mark as applied.',
  )
  await user.click(link)
  expect(currentAddress()).toBe('/')
})

test('it shows why they could not load, and reads them again', async () => {
  const works = api.applications
  api.applications = () => ({ status: 500, body: {} })
  const { user } = renderScreen('/applications')

  expect((await screen.findByRole('alert')).textContent).toBe(
    'The applications could not be loaded.The API answered 500',
  )
  expect((await tab('Waiting')).hasAttribute('disabled')).toBe(true)

  api.applications = works
  await user.click(screen.getByRole('button', { name: 'Try again' }))

  expect(await screen.findByText('0 sent')).toBeDefined()
})
