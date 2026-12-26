import { act, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, expect, test } from 'vitest'

import { FakeApi, localModel, posting, readSummary } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
  api.jobs = [posting({ id: 1, title: 'First' }), posting({ id: 2, title: 'Second' })]
})

const strip = async () => within(await screen.findByRole('region', { name: 'Summary' }))
const says = async () => (await strip()).getByRole('status').textContent
const summarize = () => screen.findByRole('button', { name: 'Summarize' })
const list = (name: string) =>
  within(screen.getByRole('list', { name }))
    .getAllByRole('listitem')
    .map((item) => item.textContent)
const asked = () => api.requests.filter((request) => request.endsWith('/summary'))

test('a paid model offers to read the posting, and says who pays', async () => {
  renderScreen('/jobs/1')

  expect(await says()).toBe('6 words. I can read them for you, on your key.')
  expect(await summarize()).toBeDefined()
  expect(asked()).toEqual([])
})

test('a local model offers it with nothing to pay', async () => {
  api.models.summary = localModel()
  renderScreen('/jobs/1')

  expect(await says()).toBe('6 words. I can read them for you.')
})

test('once asked, shows what it read in place of the offer', async () => {
  const { user } = renderScreen('/jobs/1')

  await user.click(await summarize())

  expect(await screen.findByText('Build payment APIs.')).toBeDefined()
  expect(list('It asks for')).toEqual(['5 years of Go', 'PostgreSQL in production'])
  expect(list('It comes with')).toEqual(['On call one week in six'])
  expect(
    screen.getByText('Read by qwen3.5:9b. It can be wrong. So can the posting.'),
  ).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Summarize' })).toBeNull()
  expect(asked()).toEqual(['POST /api/jobs/1/summary'])
  // It cost something, on the posting and in Investment.
  expect(api.requests.filter((request) => request === 'GET /api/spend')).toHaveLength(2)
})

test('one that is there is shown without asking, also with no key', async () => {
  api.models.summary.ready = false
  api.jobs = [posting({ id: 1, summary: readSummary({ conditions: [] }) })]
  renderScreen('/jobs/1')

  expect(await screen.findByText('Build payment APIs.')).toBeDefined()
  // A list with nothing in it is not one.
  expect(screen.queryByText('It comes with')).toBeNull()
  expect(screen.queryByText(/I have no key/)).toBeNull()
  expect(asked()).toEqual([])
})

test('says it is reading, and cannot be asked twice, also after opening another', async () => {
  let answer: () => void = () => {}
  const whenRead = api.summarize
  api.summarize = (id) =>
    new Promise((resolve) => {
      answer = () => resolve(whenRead(id))
    })
  const { user } = renderScreen('/jobs/1')

  await user.click(await summarize())
  expect(await says()).toBe('Reading. Try to look busy.')
  expect((await summarize()).hasAttribute('disabled')).toBe(true)

  await user.click(await screen.findByRole('link', { name: /Second/ }))
  await screen.findByRole('heading', { level: 2, name: 'Second' })
  expect((await summarize()).hasAttribute('disabled')).toBe(false)

  await user.click(await screen.findByRole('link', { name: /First/ }))
  await screen.findByRole('heading', { level: 2, name: 'First' })
  expect(await says()).toBe('Reading. Try to look busy.')
  act(() => answer())
  expect(await screen.findByText('Build payment APIs.')).toBeDefined()
})

test('says why it could not read it, and can be asked again', async () => {
  const works = api.summarize
  api.summarize = () => ({ status: 502, body: { detail: 'could not reach Ollama' } })
  const { user } = renderScreen('/jobs/1')

  await user.click(await summarize())
  expect((await screen.findByRole('alert')).textContent).toBe('Could not reach Ollama')

  api.summarize = works
  await user.click(await summarize())
  expect(await screen.findByText('Build payment APIs.')).toBeDefined()
  expect(screen.queryByRole('alert')).toBeNull()
})

test('without the key of the model says how to set it, with no button', async () => {
  api.models.summary = { name: 'claude-sonnet-5-6', key: 'ANTHROPIC_API_KEY', ready: false, local: false }
  renderScreen('/jobs/1')

  expect(await says()).toBe('6 words. I would read them, but I have no key.')
  expect((await strip()).getByText(/Put the key of claude-sonnet-5-6/)).toBeDefined()
  expect(screen.queryByRole('button', { name: 'Summarize' })).toBeNull()
})

test.each([null, ' \n'])('a posting with no text has nothing to read: %j', async (text) => {
  api.jobs = [posting({ id: 1, title: 'First', description_md: text })]
  renderScreen('/jobs/1')

  await screen.findByRole('heading', { level: 2, name: 'First' })
  await waitFor(() => expect(api.requests).toContain('GET /api/model'))
  await screen.findByRole('button', { name: 'Adapt resume' })
  expect(screen.queryByRole('region', { name: 'Summary' })).toBeNull()
})
