import { focusManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import {
  aboutUser,
  application,
  FakeApi,
  hoursAgo,
  job,
  noFacts,
  posting,
  project,
  resume,
  version,
} from '../test/fakeApi'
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

describe('the assistant', () => {
  const says = () => screen.getByTestId('assistant-line').textContent

  test('offers itself while no posting is open', async () => {
    renderScreen('/')
    await screen.findByText('Open a posting to read it here.')

    expect(says()).toBe('Choose one. I will do the talking.')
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

    expect(await screen.findByRole('combobox', { name: 'Language' })).toHaveProperty('value', 'es')
    await user.click(await button('Get resume'))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/7'))
    expect(resumeRequests()).toEqual([{ language: 'es', regenerate: false }])
  })

  test('that is there is opened and downloaded without asking for it', async () => {
    api.versions = [version({ id: 7 })]
    renderScreen('/jobs/1')

    expect((await open()).getAttribute('href')).toBe('/resume-versions/7')
    const pdf = screen.getByRole<HTMLAnchorElement>('link', { name: 'Download PDF' })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(screen.queryByRole('button', { name: 'Get resume' })).toBeNull()
    expect(resumeRequests()).toEqual([])
  })

  test('opens the newest one in the language chosen', async () => {
    api.versions = [
      version({ id: 7, language: 'en' }),
      version({ id: 8, language: 'es' }),
      version({ id: 9, language: 'en' }),
    ]
    const { user } = renderScreen('/jobs/1')

    expect((await open()).getAttribute('href')).toBe('/resume-versions/9')
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es')
    expect((await open()).getAttribute('href')).toBe('/resume-versions/8')
  })

  test('in a language with none is asked for', async () => {
    api.versions = [version({ id: 7, language: 'en' })]
    const { user } = renderScreen('/jobs/1')
    await open()

    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es')

    expect(screen.queryByRole('link', { name: 'Open resume' })).toBeNull()
    await user.click(await button('Get resume'))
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

    await user.click(await button('Get resume'))

    await waitFor(() => expect(resumeRequests()).toEqual([{ language: null, regenerate: false }]))
  })

  test('says it takes a while, and cannot be asked twice meanwhile', async () => {
    let answer: () => void = () => {}
    api.resume = () =>
      new Promise((resolve) => {
        answer = () => resolve({ body: resume({ id: 7 }) })
      })
    const { user, currentAddress } = renderScreen('/jobs/1')

    await user.click(await button('Get resume'))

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

    await user.click(await button('Get resume'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Set ANTHROPIC_API_KEY in .env and restart',
    )
  })

  test.each([
    {
      without: 'a profile',
      facts: { ...noFacts(), experiences: [job(1)] },
      link: 'Fill in your profile',
      to: '/resume/profile',
    },
    {
      without: 'a job or a project',
      facts: { ...noFacts(), profile: aboutUser() },
      link: 'Add a job',
      to: '/resume/experiences/new',
    },
  ])('without $without leads to it instead', async ({ facts, link, to }) => {
    api.facts = facts
    renderScreen('/jobs/1')

    expect((await screen.findByRole('link', { name: link })).getAttribute('href')).toBe(to)
    expect(screen.queryByRole('button', { name: 'Get resume' })).toBeNull()
  })

  test('needs only a project, without a job', async () => {
    api.facts = { ...noFacts(), profile: aboutUser(), projects: [project(1)] }
    renderScreen('/jobs/1')

    expect(await button('Get resume')).toBeDefined()
  })

  test('for whoever skipped the welcome, leads back to it', async () => {
    api.facts = noFacts()
    const { user } = renderScreen('/')
    await user.click(await screen.findByRole('link', { name: 'Skip for now' }))
    await user.click(await screen.findByRole('link', { name: /First/ }))

    const link = await screen.findByRole('link', { name: 'Create your resume' })

    expect(link.getAttribute('href')).toBe('/welcome')
    expect(screen.queryByRole('button', { name: 'Get resume' })).toBeNull()
  })

  test('without the key of the model says how to set it, but opens one that is there', async () => {
    api.model = { ...api.model, ready: false }
    api.versions = [version({ id: 7, language: 'es' })]
    const { user } = renderScreen('/jobs/1')

    expect(await screen.findByText(/ANTHROPIC_API_KEY/)).toBeDefined()
    expect(screen.queryByRole('button', { name: 'Get resume' })).toBeNull()
    await user.selectOptions(await screen.findByRole('combobox', { name: 'Language' }), 'es')

    expect(await open()).toBeDefined()
    expect(screen.queryByText(/ANTHROPIC_API_KEY/)).toBeNull()
  })
})

describe('applying to a posting', () => {
  const section = async () => within(await screen.findByRole('region', { name: 'Application' }))
  const select = (name: string) => screen.findByRole<HTMLSelectElement>('combobox', { name })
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
