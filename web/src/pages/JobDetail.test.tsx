import { focusManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import {
  aboutUser,
  application,
  FakeApi,
  hoursAgo,
  job,
  localModel,
  noFacts,
  posting,
  profile,
  project,
  resume,
  spend,
  version,
} from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

afterEach(() => {
  vi.restoreAllMocks()
})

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
/** What is highlighted in the original. */
const highlighted = () => [...document.querySelectorAll('mark')].map((mark) => mark.textContent)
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
    // The best one is the last to be read: it is in the bar with the buttons.
    expect(links.map((link) => [link.textContent, link.href])).toEqual([
      ['Open in We Work Remotely', 'https://wwr.example/1'],
      ['Open in We Work Remotely (2)', 'https://wwr.example/1-again'],
      ['Open in Get on Board', 'https://getonboard.example/1'],
    ])
  })

  test('says what its sources say', async () => {
    api.jobs = [
      posting({
        id: 1,
        remote_modality: 'hybrid',
        region_hint: 'Chile, Uruguay',
        seniority_hint: 'semi_senior',
        salary_raw: '5000-7000',
        expires_at: '2027-01-03T15:00:00Z',
        posted_at: hoursAgo(23 * 24),
        applications_count: 0,
      }),
    ]
    renderScreen('/jobs/1')

    expect(
      await screen.findByText(
        'Hybrid, Chile, Uruguay. Semi senior. English. Salary 5000-7000. Expires Jan 3, 2027.',
      ),
    ).toBeDefined()
    const facts = within(screen.getByRole('group', { name: 'Facts' }))
    // Zero applicants is a fact; an unknown number is not.
    expect(facts.getByText('Applicants').nextSibling?.textContent).toBe('0')
    expect(facts.getByText('Days posted').nextSibling?.textContent).toBe('23')
    expect(facts.getByText('Chance of reply').nextSibling?.textContent).toBe('0%')
  })

  test('leaves out what its sources do not say', async () => {
    api.jobs = [posting({ id: 1, title: 'First', posted_at: null, description_md: null })]
    renderScreen('/jobs/1')
    await open('First')

    expect(screen.getByText('English.')).toBeDefined()
    const facts = within(screen.getByRole('group', { name: 'Facts' }))
    expect(facts.queryByText('Applicants')).toBeNull()
    expect(facts.queryByText('Days posted')).toBeNull()
    const copy = screen.getByRole('region', { name: 'Copy of original posting' })
    expect(copy.textContent).toBe('Copy of original postingThe source gives no description.')
  })

  test('says which of the technologies it names are on file', async () => {
    api.jobs = [
      posting({
        id: 1,
        match: {
          on_file: ['Docker', 'PostgreSQL'],
          not_on_file: ['Go', 'gRPC', 'Kubernetes', 'Helm', 'Rust'],
        },
      }),
    ]
    renderScreen('/jobs/1')

    const facts = within(await screen.findByRole('group', { name: 'Facts' }))
    expect(facts.getByText('Match').nextSibling?.textContent).toBe('29%')
    expect(screen.getByText('On your file: 2').nextSibling?.textContent).toBe('Docker, PostgreSQL.')
    expect(screen.getByText('Not on file: 5').nextSibling?.textContent).toBe(
      'Go, gRPC, Kubernetes, Helm, Rust.',
    )
  })

  test('with none of them on file, matches nothing', async () => {
    api.jobs = [posting({ id: 1, match: { on_file: [], not_on_file: ['HTML'] } })]
    renderScreen('/jobs/1')

    const facts = within(await screen.findByRole('group', { name: 'Facts' }))
    expect(facts.getByText('Match').nextSibling?.textContent).toBe('0%')
    expect(screen.getByText('On your file: 0').nextSibling).toBeNull()
  })

  test('leaves out the match if there is nothing to compare', async () => {
    api.jobs = [posting({ id: 1, match: null })]
    renderScreen('/jobs/1')

    const facts = within(await screen.findByRole('group', { name: 'Facts' }))
    expect(facts.getByText('Chance of reply')).toBeDefined()
    expect(facts.queryByText('Match')).toBeNull()
    expect(screen.queryByText(/on file|on your file/i)).toBeNull()
  })

  describe('that says something about where the user is', () => {
    const quote = 'This role will be remote, and based in India.'

    beforeEach(() => {
      api.profiles = [
        profile(1, 'All postings', true),
        profile(2, 'Backend', false, { country: 'EC' }),
      ]
      api.marksPlacesFor = [2]
      api.jobs = [
        posting({
          id: 1,
          title: 'First',
          remote_modality: 'fully_remote',
          region_hint: 'Anywhere in the World',
          place: { verdict: 'no', places: ['India'], quote },
        }),
      ]
    })

    test('says it in place of what its source does, and highlights why', async () => {
      api.jobs = api.jobs.map((job) => ({ ...job, description_md: `Hello.\n\n${quote}` }))
      renderScreen('/jobs/1?profile=2')

      expect(await screen.findByText('Fully remote. Says no: India. English.')).toBeDefined()
      expect(highlighted()).toEqual([quote])
    })

    test('says it for the profile chosen, also once it is marked as seen', async () => {
      const { user } = renderScreen('/jobs/1?profile=2')
      const said = 'Fully remote. Says no: India. English.'
      await screen.findByText(said)
      await waitFor(() => expect(api.marks).toEqual(['1 seen']))
      expect(screen.getByText(said)).toBeDefined()
      expect(api.requests).toContain('PATCH /api/jobs/1?profile_id=2')

      await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'All postings')
      await user.click(await row(/First/))

      expect(
        await screen.findByText('Fully remote, Anywhere in the World. English.'),
      ).toBeDefined()
      expect(highlighted()).toEqual([])
    })
  })

  test('says how many years it asks for, and highlights where', async () => {
    const quotes = ['7+ years as an engineer', '2+ years leading a team']
    const description_md = `- Python\n- ${quotes.join('\n- ')}`
    api.jobs = [posting({ id: 1, years: { most: 7, quotes }, description_md })]
    renderScreen('/jobs/1')

    const facts = within(await screen.findByRole('group', { name: 'Facts' }))
    expect(facts.getByText('Years asked').nextSibling?.textContent).toBe('7+')
    // Only in the original: above it, they would push it out of sight.
    expect(highlighted()).toEqual(quotes)
    for (const quote of quotes) expect(screen.getAllByText(quote)).toHaveLength(1)
  })

  test('without a figure says nothing of the years', async () => {
    renderScreen('/jobs/1')

    const facts = within(await screen.findByRole('group', { name: 'Facts' }))
    expect(facts.queryByText('Years asked')).toBeNull()
  })

  test('does not say twice that it is remote', async () => {
    api.jobs = [posting({ id: 1, remote_modality: 'fully_remote', region_hint: 'Remote' })]
    renderScreen('/jobs/1')

    expect(await screen.findByText('Fully remote. English.')).toBeDefined()
  })

  test('counts the words of the original', async () => {
    api.jobs = [posting({ id: 1, posted_at: '2026-11-25T15:00:00Z' })]
    renderScreen('/jobs/1')

    expect(await screen.findByText('Nov 25, 2026, 6 words')).toBeDefined()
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

describe('with no posting open', () => {
  const terminal = () => screen.findByRole('region', { name: 'Your terminal says' })
  const pick = () => screen.findByRole('link', { name: '< Pick one from the list.' })
  const saysAll =
    'No posting open. < Pick one from the list.Looking for work is the job. Unpaid, but steady. '
  const saysWithNoList = 'No posting open. Looking for work is the job. Unpaid, but steady. '

  test('the terminal waits on the desk, and the small one leaves it the word', async () => {
    renderScreen('/')
    await waitFor(() => expect(titles()).toEqual(['First*', 'Second*', 'Third*']))

    expect((await terminal()).textContent).toBe(saysAll)
    expect(screen.getByTestId('assistant-line').textContent).toBe('')
    expect(screen.getByRole('region', { name: 'Pre-approved rejection' })).toBeDefined()
  })

  test('its link leads to the first posting, without opening it', async () => {
    const { user, currentAddress } = renderScreen('/?status=new')
    const first = await row(/First/)

    await user.click(await pick())

    expect(document.activeElement).toBe(first)
    expect(currentAddress()).toBe('/?status=new')
    expect(api.marks).toEqual([])
    // The router of the tests does not see what the browser does by itself.
    expect(window.location.hash).toBe('')

    await user.keyboard('{Enter}')
    await open('First')
  })

  test('points to no list if nothing is in it', async () => {
    api.jobs = []
    renderScreen('/')
    await screen.findByText('No postings match this profile.')

    expect((await terminal()).textContent).toBe(saysWithNoList)
  })

  test('points to no list if it could not be read', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    renderScreen('/')

    await waitFor(async () => expect((await terminal()).textContent).toBe(saysWithNoList))
  })
})

describe('the assistant', () => {
  const says = () => screen.getByTestId('assistant-line').textContent

  test('offers itself while a profile is edited', async () => {
    renderScreen('/searches/new')

    await waitFor(() => expect(says()).toBe('Choose one. I will do the talking.'))
  })

  test.each([
    { of: 'one with no draft', line: 'No draft yet. Shall I write one?' },
    { of: 'one with a draft', versions: [7], line: 'Draft ready. It sounds human now.' },
    {
      of: 'a dismissed one',
      fields: { status: 'dismissed' as const },
      line: 'Fine. I will write for the next one.',
    },
    {
      of: 'one with an application, whatever was drafted',
      versions: [7],
      fields: { application: application({ status: 'interview' }) },
      line: 'This time you will have to speak.',
    },
  ])('speaks of $of', async ({ versions = [], fields, line }) => {
    api.jobs = [posting({ id: 1, title: 'First', ...fields })]
    api.versions = versions.map((id) => version({ id }))
    renderScreen('/jobs/1?status=dismissed')

    await waitFor(() => expect(says()).toBe(line))
  })
})

describe('dismissing', () => {
  test('takes it out of the list and opens the next one', async () => {
    const { user } = renderScreen('/jobs/2')
    await open('Second')

    await user.click(await button('Dismiss'))

    await open('Third')
    expect(titles()).toEqual(['First*', 'Third'])
    expect(screen.getByText('2, all evaluated')).toBeDefined()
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

  test('gets a reply from the evaluator, which then has the next one open', async () => {
    const { user } = renderScreen('/jobs/2')
    await open('Second')
    expect(screen.getByText('system://window-07/jr-2')).toBeDefined()

    await user.click(await button('Dismiss'))

    const evaluator = within(screen.getByRole('region', { name: 'Evaluator' }))
    expect(evaluator.getByRole('status').textContent).toBe(
      'Dismissal recorded. The outcome is the same.',
    )
    await open('Third')
    expect(screen.getByText('system://window-07/jr-3')).toBeDefined()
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

describe('removing a posting sent from LinkedIn', () => {
  beforeEach(() => {
    api.jobs = [
      posting({ id: 1, title: 'First', sources: ['linkedin'] }),
      posting({ id: 2, title: 'Second', sources: ['getonboard', 'linkedin'] }),
      posting({ id: 3, title: 'Third' }),
    ]
  })

  test('goes back to the list, without it and with a reply from the evaluator', async () => {
    const { user, currentAddress } = renderScreen('/jobs/1?handpicked=1')
    await open('First')

    await user.click(await button('Remove'))

    expect(await screen.findByRole('region', { name: 'Your terminal says' })).toBeDefined()
    expect(currentAddress()).toBe('/?handpicked=1')
    await waitFor(() => expect(titles()).toEqual(['Second*']))
    expect(api.saves).toEqual([{ request: 'DELETE /api/jobs/1/linkedin' }])
    const evaluator = within(screen.getByRole('region', { name: 'Evaluator' }))
    expect(evaluator.getByRole('status').textContent).toBe('Posting removed. It was never here.')
  })

  test('leaves it with the postings of its other source', async () => {
    const { user } = renderScreen('/jobs/2?handpicked=1')
    await open('Second')
    await user.click(await button('Remove'))
    await waitFor(() => expect(titles()).toEqual(['First*']))

    await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'All postings')

    await waitFor(() => expect(titles()).toEqual(['First*', 'Second', 'Third*']))
  })

  test('is not offered for one that a sync brought', async () => {
    renderScreen('/jobs/3')

    await button('Dismiss')

    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  // It is in no list: there is nothing to remove it from.
  test('is not offered once it has an application', async () => {
    api.jobs = [
      posting({ id: 1, title: 'First', sources: ['linkedin'], application: application() }),
    ]
    renderScreen('/jobs/1')

    await button('Marked as applied')

    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull()
  })

  test('shows why it could not be removed, and keeps it open', async () => {
    api.beforeSaving = () => ({ status: 503, body: { detail: 'the database is not available' } })
    const { user, currentAddress } = renderScreen('/jobs/1?handpicked=1')
    await open('First')

    await user.click(await button('Remove'))

    expect((await screen.findByRole('alert')).textContent).toBe('The database is not available')
    expect(currentAddress()).toBe('/jobs/1?handpicked=1')
    expect(titles()).toEqual(['First', 'Second*'])
  })
})

test('the Seen tab shows a posting that was still being marked as seen', async () => {
  let finish = () => {}
  api.beforeMarking = () => new Promise<void>((resolve) => (finish = resolve))
  const { user } = renderScreen('/jobs/1')
  await open('First')

  await user.click(screen.getByRole('link', { name: 'Seen' }))
  await screen.findByText('No seen postings match this profile.')
  finish()

  await waitFor(() => expect(titles()).toEqual(['First']))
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
  const open = () => screen.findByRole<HTMLAnchorElement>('link', { name: 'Open resume' })

  test('is asked for in the language of the posting, and opened to be read', async () => {
    api.jobs = [posting({ id: 1, title: 'First', language: 'es' })]
    const { user, currentAddress } = renderScreen('/jobs/1')

    expect(await screen.findByRole('combobox', { name: 'Resume language' })).toHaveProperty('value', 'es')
    await user.click(await button('Adapt resume'))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/7'))
    expect(resumeRequests()).toEqual([{ language: 'es', regenerate: false }])
  })

  test('that is there is opened and downloaded without asking for it', async () => {
    api.versions = [version({ id: 7 })]
    renderScreen('/jobs/1')

    expect((await open()).getAttribute('href')).toBe('/resume-versions/7')
    const pdf = screen.getByRole<HTMLAnchorElement>('link', { name: 'Download PDF' })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(screen.queryByRole('button', { name: 'Adapt resume' })).toBeNull()
    expect(resumeRequests()).toEqual([])
  })

  test('comes with why them, to copy it for the form', async () => {
    const stored = version({ id: 7 })
    api.versions = [{ ...stored, content: { ...stored.content, interest: 'You need APIs.' } }]
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Copy why them'))

    expect(await navigator.clipboard.readText()).toBe('You need APIs.')
    expect(await button('Copied')).toBeDefined()
  })

  test('without why them has nothing to copy', async () => {
    api.versions = [version({ id: 7 })]
    renderScreen('/jobs/1')

    await open()
    await waitFor(() => expect(api.requests).toContain('GET /api/resume-versions/7'))
    expect(screen.queryByRole('button', { name: 'Copy why them' })).toBeNull()
  })

  test.each([
    { average: '0.069581', there: true },
    { average: null, there: false },
  ])('says what an attempt costs only if it is known: $average', async ({ average, there }) => {
    api.spend = () => ({ body: spend({ average_resume_usd: average }) })
    renderScreen('/jobs/1')
    await screen.findByText(/^Your machine rewrites it/)
    await waitFor(() => expect(api.requests).toContain('GET /api/spend'))

    const cost =
      'Each attempt is an API call on your own key: US$0.07, charged even if you are rejected.'
    if (there) expect(await screen.findByText(cost, { exact: false })).toBeDefined()
    else expect(screen.queryByText(/Each attempt/)).toBeNull()
  })

  test('says that an attempt on a local model is free, whatever the others cost', async () => {
    api.models.resume = localModel()
    renderScreen('/jobs/1')

    expect(
      await screen.findByText(
        'Your machine rewrites it so the other one will accept it. Each attempt is free. Only your graphics card suffers.',
      ),
    ).toBeDefined()
    await waitFor(() => expect(api.requests).toContain('GET /api/spend'))
    expect(screen.queryByText(/your own key/)).toBeNull()
  })

  test.each([
    { spent: '0.208744', says: 'US$0.21' },
    { spent: '0', says: 'US$0.00' },
    { spent: null, says: undefined },
  ])('says what the posting has cost, if it is known: $spent', async ({ spent, says }) => {
    api.jobs = [posting({ id: 1, spent_usd: spent })]
    renderScreen('/jobs/1')

    await screen.findByText('Sentences written by you')
    expect(screen.queryByText('Spent on this posting')?.nextSibling?.textContent).toBe(says)
  })

  test('is paid for also when it fails', async () => {
    api.resume = () => {
      api.jobs = [posting({ id: 1, spent_usd: '0.07' })]
      return { status: 502, body: { detail: 'the model did not finish' } }
    }
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Adapt resume'))

    expect((await screen.findByRole('alert')).textContent).toBe('The model did not finish')
    expect(screen.getByText('Spent on this posting').nextSibling?.textContent).toBe('US$0.07')
    // The average of an attempt changes with it.
    expect(api.requests.filter((request) => request === 'GET /api/spend')).toHaveLength(2)
  })

  test('has nothing written by the user', async () => {
    renderScreen('/jobs/1')

    const line = await screen.findByText('Sentences written by you')
    expect(line.nextSibling?.textContent).toBe('0')
  })

  test('opens the newest one in the language chosen', async () => {
    api.versions = [
      version({ id: 7, language: 'en' }),
      version({ id: 8, language: 'es' }),
      version({ id: 9, language: 'en' }),
    ]
    const { user } = renderScreen('/jobs/1')

    expect((await open()).getAttribute('href')).toBe('/resume-versions/9')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Resume language' }), 'es')
    expect((await open()).getAttribute('href')).toBe('/resume-versions/8')
  })

  test('in a language with none is asked for', async () => {
    api.versions = [version({ id: 7, language: 'en' })]
    const { user } = renderScreen('/jobs/1')
    await open()

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Resume language' }), 'es')

    expect(screen.queryByRole('link', { name: 'Open resume' })).toBeNull()
    await user.click(await button('Adapt resume'))
    await waitFor(() => expect(resumeRequests()).toEqual([{ language: 'es', regenerate: false }]))
  })

  test('without a language in the posting, is the one in the language of the facts', async () => {
    api.jobs = [posting({ id: 1, title: 'First', language: null })]
    api.facts = { ...api.facts, profile: aboutUser({ facts_language: 'es' }) }
    api.versions = [version({ id: 7, language: 'es' }), version({ id: 8, language: 'en' })]
    renderScreen('/jobs/1')

    expect((await open()).getAttribute('href')).toBe('/resume-versions/7')
    expect(screen.getByRole('option', { name: 'Language of your facts' })).toBeDefined()
  })

  test('without a language in the posting, is asked for in that of the facts', async () => {
    api.jobs = [posting({ id: 1, title: 'First', language: null })]
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Adapt resume'))

    await waitFor(() => expect(resumeRequests()).toEqual([{ language: null, regenerate: false }]))
  })

  test('says it takes a while, and cannot be asked twice meanwhile', async () => {
    let answer: () => void = () => {}
    api.resume = () =>
      new Promise((resolve) => {
        answer = () => resolve({ body: resume({ id: 7 }) })
      })
    const { user, currentAddress } = renderScreen('/jobs/1')

    await user.click(await button('Adapt resume'))

    expect(await screen.findByText(/can take a minute/)).toBeDefined()
    expect((await button('Writing')).hasAttribute('disabled')).toBe(true)
    act(() => answer())
    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/7'))
  })

  test('shows why it could not be written', async () => {
    api.resume = () => ({
      status: 502,
      body: { detail: 'set ANTHROPIC_API_KEY in .env and restart' },
    })
    const { user } = renderScreen('/jobs/1')

    await user.click(await button('Adapt resume'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Set ANTHROPIC_API_KEY in .env and restart',
    )
  })

  test.each([
    {
      without: 'a profile',
      facts: { ...noFacts(), experiences: [job(1)] },
      says: 'Your resume has no name yet.',
      link: 'Fill in your profile',
      to: '/resume/profile',
    },
    {
      without: 'a job or a project',
      facts: { ...noFacts(), profile: aboutUser() },
      says: 'Your resume has no job or project yet.',
      link: 'Add a job',
      to: '/resume/experiences/new',
    },
  ])('without $without says so, and leads to it', async ({ facts, says, link, to }) => {
    api.facts = facts
    renderScreen('/jobs/1')

    const there = await screen.findByRole('link', { name: link })
    expect(there.getAttribute('href')).toBe(to)
    expect(there.parentElement?.textContent).toBe(`${says} ${link}`)
    expect(screen.queryByRole('button', { name: 'Adapt resume' })).toBeNull()
  })

  test('needs only a project, without a job', async () => {
    api.facts = { ...noFacts(), profile: aboutUser(), projects: [project(1)] }
    renderScreen('/jobs/1')

    expect(await button('Adapt resume')).toBeDefined()
  })

  test('for whoever skipped the welcome, leads back to it', async () => {
    api.facts = noFacts()
    const { user } = renderScreen('/')
    await user.click(await screen.findByRole('link', { name: 'Skip for now' }))
    await user.click(await screen.findByRole('link', { name: /First/ }))

    const link = await screen.findByRole('link', { name: 'Create your resume' })

    expect(link.getAttribute('href')).toBe('/welcome')
    expect(screen.queryByRole('button', { name: 'Adapt resume' })).toBeNull()
  })

  test('without the key of the model says how to set it, but opens one that is there', async () => {
    api.models.resume.ready = false
    api.versions = [version({ id: 7, language: 'es' })]
    const { user } = renderScreen('/jobs/1')

    expect(await screen.findByText(/ANTHROPIC_API_KEY/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Adapt resume' })).toBeNull()
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Resume language' }), 'es')

    expect(await open()).toBeDefined()
    expect(screen.queryByText(/ANTHROPIC_API_KEY/)).toBeNull()
  })
})

describe('the applications with no reply', () => {
  const unanswered = () => screen.queryByRole('region', { name: 'Applications with no reply' })
  const papers = () =>
    within(unanswered()!)
      .getAllByRole('link')
      .map((paper) => [paper.textContent, paper.getAttribute('href')])
  const sent = (id: number, title: string, fields: Parameters<typeof application>[0]) =>
    posting({
      id,
      title,
      status: 'seen',
      application: application({ id, job_posting_id: id, ...fields }),
    })

  test('are those that wait and those that were ignored, with the days they have', async () => {
    api.jobs = [
      sent(1, 'First', { status: 'applied', applied_at: hoursAgo(3 * 24) }),
      sent(2, 'Second', { status: 'ghosted', applied_at: hoursAgo(41 * 24) }),
      sent(3, 'Third', { status: 'rejected' }),
    ]
    renderScreen('/?status=new')

    await waitFor(() => expect(unanswered()).not.toBeNull())
    expect(papers()).toEqual([
      ['Day 3FirstAcme', '/jobs/1?status=new'],
      ['Day 41SecondAcme', '/jobs/2?status=new'],
    ])
    expect(within(unanswered()!).getByText('2 of 3')).toBeDefined()
  })

  test('include the one just recorded', async () => {
    const { user } = renderScreen('/jobs/1')
    await open('First')
    expect(unanswered()).toBeNull()

    await waitFor(async () =>
      expect((await button('Mark as applied')).hasAttribute('disabled')).toBe(false),
    )
    await user.click(await button('Mark as applied'))

    await waitFor(() => expect(unanswered()).not.toBeNull())
    expect(papers()).toEqual([['Day 0FirstAcme', '/jobs/1']])
  })

  test('are not there when every one was answered', async () => {
    api.jobs = [sent(1, 'First', { status: 'offer' })]
    renderScreen('/')

    await screen.findByText('Pre-approved rejection')
    await waitFor(() => expect(api.requests).toContain('GET /api/applications'))
    expect(unanswered()).toBeNull()
  })
})

describe('applying to a posting', () => {
  const section = async () => within(await screen.findByRole('region', { name: 'Application' }))
  const select = (name: string) => screen.findByRole<HTMLSelectElement>('combobox', { name })
  const evaluator = () =>
    within(screen.getByRole('region', { name: 'Evaluator' })).getByRole('status').textContent
  const optionsOf = (box: HTMLElement) =>
    within(box).getAllByRole('option').map((option) => option.textContent)

  beforeEach(() => {
    api.versions = [
      version({ id: 9, language: 'es', created_at: '2026-12-17T15:00:00Z' }),
      version({ id: 10, language: 'en', created_at: '2026-12-18T15:00:00Z' }),
    ]
  })

  test('records the newest resume, and takes the posting out of the list', async () => {
    const { user, currentAddress } = renderScreen('/jobs/1')
    await waitFor(() => expect(titles()).toHaveLength(3))
    await screen.findByRole('option', { name: 'Version 10, English, Dec 18, 2026' })

    await user.click(await button('Mark as applied'))

    expect(await select('Status')).toHaveProperty('value', 'applied')
    expect(await select('Resume sent (optional)')).toHaveProperty('value', '10')
    expect(api.saves).toEqual([
      {
        request: 'POST /api/jobs/1/application',
        body: { status: 'applied', resume_version_id: 10, notes: null },
      },
    ])
    await waitFor(() => expect(titles()).toEqual(['Second*', 'Third*']))
    // It stays open, and dismissing it would change nothing.
    expect(currentAddress()).toBe('/jobs/1')
    expect(screen.queryByRole('button', { name: 'Dismiss' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Mark as applied' })).toBeNull()
    expect((await button('Marked as applied')).hasAttribute('disabled')).toBe(true)
  })

  test('brings into view what was recorded, with a reply from the evaluator', async () => {
    const scrolled: (string | null)[] = []
    vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(function (this: Element) {
      // With the form already in it: before, there would be less to bring.
      if (within(this as HTMLElement).queryByRole('combobox', { name: 'Status' })) {
        scrolled.push(this.getAttribute('aria-label'))
      }
    })
    const { user } = renderScreen('/jobs/1')
    await screen.findByRole('option', { name: /^Version 10/ })

    await user.click(await button('Mark as applied'))

    await select('Status')
    expect(scrolled).toEqual(['Application'])
    expect(evaluator()).toBe('Document received. Nothing has changed.')
  })

  test('records the resume chosen, the newest offered first', async () => {
    const { user } = renderScreen('/jobs/1')
    await screen.findByRole('option', { name: /^Version 10/ })

    const resumes = await select('Resume sent (optional)')
    expect(optionsOf(resumes)).toEqual([
      'No resume recorded',
      'Version 10, English, Dec 18, 2026',
      'Version 9, Spanish, Dec 17, 2026',
    ])
    await user.selectOptions(resumes, '9')
    await user.click(await button('Mark as applied'))

    await select('Status')
    expect(api.saves[0]?.body).toMatchObject({ resume_version_id: 9 })
  })

  test('can record no resume', async () => {
    const { user } = renderScreen('/jobs/1')
    await screen.findByRole('option', { name: /^Version 10/ })

    await user.selectOptions(await select('Resume sent (optional)'), 'No resume recorded')
    await user.click(await button('Mark as applied'))

    await select('Status')
    expect(api.saves[0]?.body).toMatchObject({ resume_version_id: null })
  })

  test('shows why it could not be recorded', async () => {
    api.beforeSaving = () => ({ status: 500, body: {} })
    const { user } = renderScreen('/jobs/1')
    await screen.findByRole('option', { name: /^Version 10/ })

    await user.click(await button('Mark as applied'))

    expect((await screen.findByRole('alert')).textContent).toBe('The API answered 500')
    expect(titles()).toHaveLength(3)
  })

  describe('once it has an application', () => {
    beforeEach(() => {
      const applied = application({
        resume_version_id: 9,
        status: 'screening',
        notes: 'Talk to Ada',
        history: [
          { status: 'applied', changed_at: '2026-12-10T15:00:00Z' },
          { status: 'screening', changed_at: '2026-12-15T15:00:00Z' },
        ],
      })
      api.jobs = [posting({ id: 1, title: 'First', status: 'seen', application: applied })]
    })
    const history = async () =>
      within((await section()).getByRole('list', { name: 'History' }))
        .getAllByRole('listitem')
        .map((change) => change.textContent)

    test('shows how it is going, and everything it has gone through', async () => {
      renderScreen('/jobs/1')
      await screen.findByRole('option', { name: /^Version 9/ })

      expect(await select('Status')).toHaveProperty('value', 'screening')
      expect(await select('Resume sent (optional)')).toHaveProperty('value', '9')
      expect((await section()).getByRole('textbox')).toHaveProperty('value', 'Talk to Ada')
      expect(await history()).toEqual(['Applied, Dec 10, 2026', 'Screening, Dec 15, 2026'])
    })

    test('saves what changed, and adds the new status to its history', async () => {
      const { user } = renderScreen('/jobs/1')
      await user.selectOptions(await select('Status'), 'Interview')
      await user.clear((await section()).getByRole('textbox'))

      await user.click((await section()).getByRole('button', { name: 'Save' }))

      expect(await screen.findByText('Saved')).toBeDefined()
      expect(api.saves).toEqual([
        {
          request: 'PUT /api/applications/1',
          body: { status: 'interview', resume_version_id: 9, notes: null },
        },
      ])
      expect((await history()).map((change) => change?.split(',')[0])).toEqual([
        'Applied',
        'Screening',
        'Interview',
      ])
      expect(evaluator()).toBe('A person was involved. It will be corrected.')
    })

    test('gets no reply if its status did not change', async () => {
      const { user } = renderScreen('/jobs/1')
      await user.type((await section()).getByRole('textbox'), ' again')

      await user.click((await section()).getByRole('button', { name: 'Save' }))

      expect(await screen.findByText('Saved')).toBeDefined()
      expect(evaluator()).toBe('')
    })

    test('does not bring it into view when it is only opened', async () => {
      const scroll = vi.spyOn(Element.prototype, 'scrollIntoView')
      renderScreen('/jobs/1')

      await select('Status')

      expect(scroll).not.toHaveBeenCalled()
    })

    test('asks before leaving with changes not saved', async () => {
      const { user, currentAddress } = renderScreen('/jobs/1')
      await user.type((await section()).getByRole('textbox'), '!')

      await user.click(screen.getByRole('link', { name: 'Seen' }))

      const question = { name: 'Your changes are not saved' }
      expect(await screen.findByRole('alertdialog', question)).toBeDefined()
      expect(currentAddress()).toBe('/jobs/1')
    })

    test('is deleted after asking, and its posting is back in the list', async () => {
      const { user } = renderScreen('/jobs/1')
      await user.click((await section()).getByRole('button', { name: 'Delete' }))
      expect(titles()).toEqual([])

      const question = 'Delete this application, its notes and its history? It cannot be undone.'
      const dialog = await screen.findByRole('alertdialog', { name: question })
      await user.click(within(dialog).getByRole('button', { name: 'Delete it' }))

      expect(await button('Mark as applied')).toBeDefined()
      expect(await button('Dismiss')).toBeDefined()
      expect(api.saves).toEqual([{ request: 'DELETE /api/applications/1' }])
      await waitFor(() => expect(titles()).toEqual(['First']))
    })
  })

  test('the resume sent is then locked, even if it was read before', async () => {
    const { user, currentAddress } = renderScreen('/jobs/1')
    await user.click(await screen.findByRole('link', { name: 'Open resume' }))
    expect(await button('Save')).toBeDefined()
    await user.click(screen.getByRole('link', { name: 'Back to the posting' }))
    await screen.findByRole('option', { name: /^Version 10/ })

    await user.click(await button('Mark as applied'))
    await select('Status')
    await user.click(await screen.findByRole('link', { name: 'Open resume' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/10'))
    expect(await screen.findByText(/^You sent this resume/)).toBeDefined()
  })
})
