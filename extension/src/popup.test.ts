// @vitest-environment jsdom
import { beforeEach, expect, test, vi } from 'vitest'

import type { Posting, Reading } from './read.ts'

const POSTING: Posting = {
  job_id: '4100000001',
  title: 'Platform <b>Engineer</b>',
  company: 'Example Agency',
  location: 'Ecuador',
  workplace_type: 'Remote',
  description_html: '<strong>About<br></strong>Our <a>tools</a>.<ul><li>Python &amp; Go</li></ul>',
}

let requests: { url: string; body: unknown }[]

beforeEach(() => {
  document.body.innerHTML = '<main></main>'
  requests = []
})

/** Open the popup on a tab, where the page reads as given. */
async function open(reading: Reading, address = 'https://www.linkedin.com/jobs/view/4100000001/') {
  const executeScript = vi.fn(async () => [{ result: reading }])
  vi.stubGlobal('chrome', {
    tabs: { query: async () => [{ id: 7, url: address }] },
    scripting: { executeScript },
  })
  vi.resetModules()
  await import('./popup.ts')
  await vi.waitFor(() => expect(says()).not.toBe(''))
  return executeScript
}

/** What the API answers to what is sent. */
function answers(status: number, body: unknown) {
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    requests.push({ url, body: JSON.parse(String(init.body)) })
    return new Response(JSON.stringify(body), { status })
  })
}

const says = () => document.querySelector('main')?.textContent ?? ''
const button = () => document.querySelector('button')
const alert = () => document.querySelector('[role=alert]')?.textContent
const status = () => document.querySelector('[role=status]')?.textContent

test('shows what was read, as text, before sending anything', async () => {
  answers(201, {})

  await open({ posting: POSTING })

  const lines = [...(document.querySelector('main')?.children ?? [])].map((one) => one.textContent)
  expect(lines).toEqual([
    'Platform <b>Engineer</b>',
    'Example Agency',
    'Remote, Ecuador',
    'About Our tools. Python & Go',
    'Send to Job Radar',
  ])
  expect(requests).toEqual([])
})

test('shows only how a long description starts', async () => {
  await open({ posting: { ...POSTING, description_html: `<p>${'x'.repeat(301)}</p>` } })

  expect(document.querySelector('.excerpt')?.textContent).toBe(`${'x'.repeat(300)}…`)
})

test.each([
  [201, true, 'Saved. Open in Job Radar'],
  [200, false, 'Already in Job Radar. Open in Job Radar'],
])('sends it, and leads to it (%i)', async (code, isNew, said) => {
  answers(code, { id: 42, new: isNew })
  await open({ posting: POSTING })

  button()?.click()

  await vi.waitFor(() => expect(status()).toBe(said))
  expect(requests).toEqual([{ url: 'http://127.0.0.1:8000/api/jobs/linkedin', body: POSTING }])
  const link = document.querySelector('a')
  expect(link?.href).toBe('http://127.0.0.1:8000/jobs/42?handpicked=1')
  expect(link?.target).toBe('_blank')
  expect(button()).toBeNull()
})

test('says that Job Radar is not running, and can be sent again', async () => {
  vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
  await open({ posting: POSTING })

  button()?.click()
  await vi.waitFor(() =>
    expect(alert()).toBe('Job Radar is not running at http://127.0.0.1:8000.'),
  )
  answers(201, { id: 42, new: true })
  button()?.click()

  await vi.waitFor(() => expect(status()).toBe('Saved. Open in Job Radar'))
  expect(alert()).toBeUndefined()
})

test.each([
  ['the description has no text', 'the description has no text'],
  [
    [{ loc: ['body', 'title'], msg: 'String should have at most 300 characters' }],
    'title: String should have at most 300 characters',
  ],
])('says why it was refused: %j', async (detail, why) => {
  answers(422, { detail })
  await open({ posting: POSTING })

  button()?.click()

  await vi.waitFor(() => expect(alert()).toBe(`Job Radar refused it: ${why}`))
})

test.each([
  ['posting', 'Open a LinkedIn job posting first.'],
  ['title', "Couldn't read the title from this page."],
  ['company', "Couldn't read the company from this page."],
  ['description', "Couldn't read the description from this page."],
] as const)('says that the %s is missing', async (missing, said) => {
  await open({ missing })

  expect(alert()).toBe(said)
  expect(button()).toBeNull()
})

test('does not even look at a page that is not of LinkedIn', async () => {
  const executeScript = await open({ posting: POSTING }, 'https://www.linkedin.com.example.com/')

  expect(alert()).toBe('Open a LinkedIn job posting first.')
  expect(executeScript).not.toHaveBeenCalled()
})
