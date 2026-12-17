import { focusManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { FakeApi, hoursAgo, posting, resume } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
  api.jobs = [
    posting({ id: 1, title: 'First' }),
    posting({ id: 2, title: 'Second' }),
    posting({ id: 3, title: 'Third' }),
  ]
})

/** The titles in the list, with a * on the new ones. */
function titles(): string[] {
  const list = screen.queryByRole('list', { name: 'Postings' })
  if (!list) return []
  return within(list)
    .getAllByRole('link')
    .map((row) => {
      const title = /First|Second|Third/.exec(row.textContent ?? '')?.[0] ?? '?'
      return row.textContent?.startsWith('New') ? `${title}*` : title
    })
}

const open = (title: string) => screen.findByRole('heading', { level: 2, name: title })
const button = (name: string) => screen.findByRole('button', { name })
const row = (title: RegExp) => screen.findByRole('link', { name: title })

describe('reading a posting', () => {
  test('shows the description formatted, with a link to each listing', async () => {
    const listing = { url: '', expires_at: null, last_seen_at: hoursAgo(1) }
    api.jobs = [
      posting({
        id: 1,
        description_md: '## You will\n\n- write Python\n- review code',
        sightings: [
          { ...listing, source: 'getonboard', url: 'https://getonboard.example/1' },
          { ...listing, source: 'weworkremotely', url: 'https://wwr.example/1' },
          { ...listing, source: 'weworkremotely', url: 'https://wwr.example/1-again' },
        ],
      }),
    ]
    renderScreen('/jobs/1')

    expect(await screen.findByRole('heading', { name: 'You will' })).toBeDefined()
    expect(screen.getByText('write Python').tagName).toBe('LI')
    const links = screen.getAllByRole<HTMLAnchorElement>('link', { name: /^Open in/ })
    expect(links.map((link) => [link.textContent, link.href])).toEqual([
      ['Open in Get on Board', 'https://getonboard.example/1'],
      ['Open in We Work Remotely', 'https://wwr.example/1'],
      ['Open in We Work Remotely (2)', 'https://wwr.example/1-again'],
    ])
  })

  test('shows the facts it has and leaves out the rest', async () => {
    api.jobs = [posting({ id: 1, seniority_hint: 'semi_senior', applications_count: 0 })]
    renderScreen('/jobs/1')

    const facts = await screen.findByRole('group', { name: 'Facts' })

    expect(within(facts).getByText('semi senior')).toBeDefined()
    // Zero applicants is a fact; an unknown number is not.
    expect(within(facts).getByText('Applicants').nextSibling?.textContent).toBe('0')
    expect(within(facts).queryByText('Salary')).toBeNull()
  })

  test('says that a posting is closed', async () => {
    api.jobs = [posting({ id: 1, is_open: false, closed_at: hoursAgo(1) })]
    renderScreen('/jobs/1')

    expect(await screen.findByText('Closed: no source lists this posting anymore.')).toBeDefined()
  })

  test('says that a posting does not exist', async () => {
    renderScreen('/jobs/99')

    expect(await screen.findByText('Posting 99 not found')).toBeDefined()
  })
})

describe('opening a posting', () => {
  test('marks a new one as seen, in the list and in the API', async () => {
    const { user, currentAddress } = renderScreen('/?status=new')

    await user.click(await row(/First/))
    await open('First')

    expect(currentAddress()).toBe('/jobs/1?status=new')
    await waitFor(() => expect(api.statusOf(1)).toBe('seen'))
    expect(titles()).toEqual(['First', 'Second*', 'Third*'])
  })

  test.each(['seen', 'dismissed'] as const)('does not touch a %s one', async (status) => {
    api.jobs = [posting({ id: 1, title: 'First', status })]
    renderScreen('/jobs/1?status=' + status)

    await open('First')

    expect(api.marks).toEqual([])
  })

  describe('from the New tab', () => {
    afterEach(() => focusManager.setFocused(undefined))

    test('keeps it in the list after coming back to the window', async () => {
      const { user } = renderScreen('/?status=new')
      await user.click(await row(/First/))
      await waitFor(() => expect(api.statusOf(1)).toBe('seen'))

      act(() => focusManager.setFocused(false))
      act(() => focusManager.setFocused(true))
      // Something else does reload then: wait for it, or this proves nothing.
      await waitFor(() =>
        expect(api.requests.filter((r) => r === 'GET /api/sync/runs')).toHaveLength(2),
      )

      expect(titles()).toEqual(['First', 'Second*', 'Third*'])
    })
  })

  test('puts it back as new if it could not be marked', async () => {
    api.beforeMarking = () => {
      throw new Error('refused')
    }
    renderScreen('/jobs/1')

    expect(
      await screen.findByText('Could not mark “First” as seen: The API answered 500'),
    ).toBeDefined()
    expect(titles()).toEqual(['First*', 'Second*', 'Third*'])
    // Once: failing must not make it try forever.
    expect(api.marks).toEqual(['1 seen'])
  })
})

describe('dismissing', () => {
  test('takes it out of the list and opens the next one', async () => {
    const { user } = renderScreen('/jobs/2')
    await open('Second')

    await user.click(await button('Dismiss'))

    await open('Third')
    expect(titles()).toEqual(['First*', 'Third'])
    expect(screen.getByText('2 postings')).toBeDefined()
    await waitFor(() => expect(api.statusOf(2)).toBe('dismissed'))
  })

  test('opens the previous one after the last, and none after the only one', async () => {
    api.jobs = api.jobs.slice(0, 2)
    const { user, currentAddress } = renderScreen('/jobs/2')
    await open('Second')

    await user.click(await button('Dismiss'))
    await open('First')
    await user.click(await button('Dismiss'))

    expect(await screen.findByText('No postings match this profile.')).toBeDefined()
    expect(currentAddress()).toBe('/')
  })

  test('can be undone: it goes back to its place, as seen', async () => {
    const { user } = renderScreen('/jobs/2')
    await open('Second')
    await user.click(await button('Dismiss'))
    await open('Third')

    await user.click(await button('Undo'))

    await open('Second')
    expect(titles()).toEqual(['First*', 'Second', 'Third'])
    await waitFor(() => expect(api.statusOf(2)).toBe('seen'))
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
  })

  test('puts back only the one that failed', async () => {
    api.beforeMarking = async (id, status) => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      if (id === 1 && status === 'dismissed') throw new Error('refused')
    }
    const { user } = renderScreen('/jobs/1')
    await open('First')

    await user.click(await button('Dismiss'))
    await open('Second')
    await user.click(await button('Dismiss'))

    expect(
      await screen.findByText('Could not dismiss “First”: The API answered 500'),
    ).toBeDefined()
    expect(titles()).toEqual(['First', 'Third'])
    await waitFor(() => expect(api.statusOf(2)).toBe('dismissed'))
  })

  test('right after opening ends dismissed, even if marking it as seen is slow', async () => {
    api.beforeMarking = async (_, status) => {
      if (status === 'seen') await new Promise((resolve) => setTimeout(resolve, 60))
    }
    api.jobs = api.jobs.slice(0, 1)
    const { user } = renderScreen('/jobs/1')
    await open('First')

    await user.click(await button('Dismiss'))

    await waitFor(() => expect(api.marks).toEqual(['1 seen', '1 dismissed']))
    await new Promise((resolve) => setTimeout(resolve, 100))
    expect(api.statusOf(1)).toBe('dismissed')
  })
})

describe('the Dismissed tab', () => {
  test('opening a posting just dismissed does not bring it back', async () => {
    const { user } = renderScreen('/jobs/1')
    await open('First')
    await user.click(await button('Dismiss'))
    await open('Second')

    await user.click(screen.getByRole('link', { name: 'Dismissed' }))
    await user.click(await row(/First/))

    await button('Restore')
    await waitFor(() => expect(api.statusOf(2)).toBe('seen'))
    expect(api.marks).toEqual(['1 seen', '1 dismissed', '2 seen'])
  })

  test('shows a posting whose dismissal was still on its way', async () => {
    let finish = () => {}
    const { user } = renderScreen('/jobs/1')
    await open('First')
    await waitFor(() => expect(api.statusOf(1)).toBe('seen'))
    // As during a sync, which holds the postings for a moment.
    api.beforeMarking = () => new Promise<void>((resolve) => (finish = resolve))

    await user.click(await button('Dismiss'))
    await user.click(screen.getByRole('link', { name: 'Dismissed' }))
    await screen.findByText('No dismissed postings match this profile.')
    finish()

    await waitFor(() => expect(titles()).toEqual(['First']))
  })

  test('restores a posting', async () => {
    api.jobs = [posting({ id: 1, title: 'First', status: 'dismissed' })]
    const { user } = renderScreen('/jobs/1?status=dismissed')

    await user.click(await button('Restore'))

    await button('Dismiss')
    expect(titles()).toEqual([])
    await waitFor(() => expect(api.statusOf(1)).toBe('seen'))
  })
})

describe('the resume for a posting', () => {
  const resumeRequests = () =>
    api.saves.filter((save) => save.request === 'POST /api/jobs/1/resume').map((s) => s.body)

  test('is asked for in the language of the posting, and offers its PDF', async () => {
    api.jobs = [posting({ id: 1, title: 'First', language: 'es' })]
    api.resume = (_, body) => ({
      body: resume({ id: 7, language: body.language ?? 'en' }),
    })
    const { user } = renderScreen('/jobs/1')

    expect(await screen.findByRole('combobox', { name: 'Language' })).toHaveProperty('value', 'es')
    await user.click(await button('Get resume'))

    const pdf = await screen.findByRole<HTMLAnchorElement>('link', {
      name: 'Download PDF',
    })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(screen.getByText(/Written by claude-opus-5-5 on Dec 16, 2026/)).toBeDefined()
    expect(resumeRequests()).toEqual([{ language: 'es', regenerate: false }])
  })

  test('says when it was already there and no model was asked', async () => {
    api.resume = () => ({ body: resume({ generated: false }) })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    expect(await screen.findByText(/already there: nothing was spent/)).toBeDefined()
  })

  test('can be written again, which asks the model', async () => {
    const { user } = renderScreen('/jobs/1')
    await user.click(await button('Get resume'))

    await user.click(await button('Regenerate'))

    await waitFor(() =>
      expect(resumeRequests()).toEqual([
        { language: 'en', regenerate: false },
        { language: 'en', regenerate: true },
      ]),
    )
  })

  test('in another language is another resume', async () => {
    const { user } = renderScreen('/jobs/1')
    await user.click(await button('Get resume'))
    await screen.findByRole('link', { name: 'Download PDF' })

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es')

    expect(screen.queryByRole('link', { name: 'Download PDF' })).toBeNull()
    await user.click(await button('Get resume'))
    await waitFor(() =>
      expect(resumeRequests()).toContainEqual({
        language: 'es',
        regenerate: false,
      }),
    )
  })

  test('without a language in the posting, goes in that of the facts', async () => {
    api.jobs = [posting({ id: 1, title: 'First', language: null })]
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    await waitFor(() => expect(resumeRequests()).toEqual([{ language: null, regenerate: false }]))
    expect(screen.getByRole('option', { name: 'Language of your facts' })).toBeDefined()
  })

  test('says it takes a while, and cannot be asked twice meanwhile', async () => {
    let answer: () => void = () => {}
    api.resume = () =>
      new Promise((resolve) => {
        answer = () => resolve({ body: resume() })
      })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    expect(await screen.findByText(/can take a minute/)).toBeDefined()
    expect((await button('Writing')).hasAttribute('disabled')).toBe(true)
    act(() => answer())
    expect(await screen.findByRole('link', { name: 'Download PDF' })).toBeDefined()
  })

  test('shows what the validator found, blocking first, and still offers its PDF', async () => {
    api.resume = () => ({
      body: resume({
        validation: {
          ok: false,
          issues: [
            {
              severity: 'warning',
              code: 'seniority_claim',
              field: 'headline',
              message: '"Senior" is in no role nor in your headline.',
            },
            {
              severity: 'blocking',
              code: 'invented_number',
              field: 'exp:12',
              message: '40 is not in the original bullet.',
            },
            {
              severity: 'blocking',
              code: 'undeclared_tech',
              field: 'translation:Java',
              message: 'Kotlin is not in "Java".',
            },
          ],
        },
      }),
    })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    const blocking = await screen.findByRole('list', { name: 'It says what your facts do not' })
    expect(within(blocking).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Bullet exp:12: 40 is not in the original bullet.',
      'Translation of "Java": Kotlin is not in "Java".',
    ])
    const warnings = screen.getByRole('list', { name: 'Worth a look' })
    expect(within(warnings).getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Headline: "Senior" is in no role nor in your headline.',
    ])
    expect(screen.getByRole('link', { name: 'Download PDF' })).toBeDefined()
    expect(screen.getByText(/Nothing else is checked/)).toBeDefined()
  })

  test('says when the validator found nothing', async () => {
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    expect(await screen.findByText(/every number and named technology is in your facts/)).toBeDefined()
    expect(screen.queryByRole('list', { name: 'It says what your facts do not' })).toBeNull()
    expect(screen.queryByRole('list', { name: 'Worth a look' })).toBeNull()
  })

  test('says when it was written before resumes were checked', async () => {
    api.resume = () => ({ body: resume({ validation: null }) })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    expect(await screen.findByText(/Not checked: it was written before/)).toBeDefined()
  })

  test('shows why it could not be written', async () => {
    api.resume = () => ({
      status: 502,
      body: { detail: 'set ANTHROPIC_API_KEY in .env and restart' },
    })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Set ANTHROPIC_API_KEY in .env and restart',
    )
  })
})
