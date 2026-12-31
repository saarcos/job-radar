import { focusManager, onlineManager } from '@tanstack/react-query'
import { act, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import { FakeApi, hoursAgo, posting, profile, run } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

/** The text of each row of the list, once it has loaded. */
async function rows(): Promise<(string | null)[]> {
  const list = await screen.findByRole('list', { name: 'Postings' })
  return within(list)
    .getAllByRole('link')
    .map((link) => link.textContent)
}

describe('the list', () => {
  test('shows what identifies each posting, and which are new', async () => {
    api.jobs = [
      posting({
        id: 1,
        title: 'Backend Engineer',
        company: 'Acme',
        region_hint: 'Anywhere in the World',
        posted_at: hoursAgo(50),
      }),
      posting({ id: 2, title: 'Data Engineer', company: 'Globex', status: 'seen' }),
    ]
    renderScreen()

    const [first, second] = await rows()

    for (const text of ['New', 'Backend Engineer', 'Acme', 'Anywhere in the World', '2 d']) {
      expect(first).toContain(text)
    }
    expect(second).not.toContain('New')
    expect(screen.getByText('2, all evaluated')).toBeDefined()
  })

  test('asks for every posting at once', async () => {
    renderScreen()

    await waitFor(() => expect(api.requests).toContain('GET /api/jobs?size=2000'))
  })

  test('says when there are more than it shows', async () => {
    api.jobs = [posting({ id: 1 })]
    api.total = 2310
    renderScreen()

    expect(await screen.findByText('Showing 1 of 2310 postings')).toBeDefined()
  })

  test('says that nothing matches', async () => {
    renderScreen()

    expect(await screen.findByText('No postings match this profile.')).toBeDefined()
  })

  test('invites to sync when nothing was ever fetched', async () => {
    api.runs = []
    renderScreen()

    expect(await screen.findByText('No postings yet. Press Check sources to fetch them.')).toBeDefined()
    expect(screen.getByText('Never checked.')).toBeDefined()
  })

  test('shows why it could not load', async () => {
    renderScreen('/?profile=9')

    expect(await screen.findByText('Search profile 9 not found')).toBeDefined()
  })

  test('says that the API is down', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    renderScreen()

    expect(await screen.findByText('The API does not answer')).toBeDefined()
  })

  describe('with no internet connection', () => {
    beforeEach(() => onlineManager.setOnline(false))
    afterEach(() => onlineManager.setOnline(true))

    test('loads all the same: the API is on this machine', async () => {
      api.jobs = [posting({ id: 1 })]
      renderScreen()

      expect(await rows()).toHaveLength(1)
    })
  })
})

describe('the filters', () => {
  beforeEach(() => {
    api.profiles = [profile(1, 'All postings', true), profile(2, 'Backend')]
    api.jobs = [
      posting({ id: 1, title: 'New one' }),
      posting({ id: 2, title: 'Seen one', status: 'seen' }),
      posting({ id: 3, title: 'Dismissed one', status: 'dismissed' }),
    ]
    api.shownBy = { 2: [2, 3] }
  })

  test('start on the default profile, without the dismissed postings', async () => {
    renderScreen()

    expect(await rows()).toHaveLength(2)
    const selector = await screen.findByRole<HTMLSelectElement>('combobox', { name: 'Profile' })
    expect(selector.selectedOptions[0]?.text).toBe('All postings')
    expect(screen.getByRole('link', { name: 'All' }).getAttribute('aria-current')).toBe('page')
  })

  test('go to the address', async () => {
    const { user, currentAddress } = renderScreen()
    await rows()

    await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'Backend')
    await user.click(screen.getByRole('link', { name: 'Dismissed' }))

    expect(currentAddress()).toBe('/?profile=2&status=dismissed')
    await waitFor(async () => expect((await rows())[0]).toContain('Dismissed one'))
  })

  describe('with a profile that says where the user is', () => {
    beforeEach(() => {
      api.profiles = [{ ...profile(1, 'Mine', true), country: 'EC' }, profile(2, 'Anywhere')]
      api.shownBy = {}
      api.elsewhere = [1]
    })

    test('keep apart what hires only in other places', async () => {
      const { user, currentAddress } = renderScreen('/?status=seen')
      expect((await rows())[0]).toContain('Seen one')

      await user.click(await screen.findByRole('link', { name: 'Abroad' }))

      expect(currentAddress()).toBe('/?apart=elsewhere')
      await waitFor(async () => expect((await rows())[0]).toContain('New one'))
      expect(api.requests).toContain('GET /api/jobs?apart=elsewhere&size=2000')
      expect(screen.getByRole('link', { name: 'Abroad' }).getAttribute('aria-current')).toBe('page')
      expect(screen.getByRole('link', { name: 'All' }).getAttribute('aria-current')).toBeNull()

      await user.click(screen.getByRole('link', { name: 'All' }))
      expect(currentAddress()).toBe('/')
    })

    test('say so when there is nothing in other places', async () => {
      api.elsewhere = []
      renderScreen('/?apart=elsewhere')

      expect(await screen.findByText('Nobody abroad offers to help you move.')).toBeDefined()
    })

    test('do not offer it for a profile that does not say', async () => {
      renderScreen('/?profile=2')
      await rows()

      expect(screen.queryByRole('link', { name: 'Abroad' })).toBeNull()
    })
  })

  describe('with weak matches', () => {
    test.each([{ min_tech_match: 40 }, { beginner_keywords: ['devops'] }])(
      'keep them apart for a profile with %o',
      async (asks) => {
        api.profiles = [profile(1, 'Mine', true, asks)]
        api.weak = [1]
        const { user, currentAddress } = renderScreen('/?status=seen')
        expect((await rows())[0]).toContain('Seen one')

        await user.click(await screen.findByRole('link', { name: 'Weak' }))

        expect(currentAddress()).toBe('/?apart=weak')
        await waitFor(async () => expect((await rows())[0]).toContain('New one'))
        const tab = screen.getByRole('link', { name: 'Weak' })
        expect(tab.getAttribute('aria-current')).toBe('page')
      },
    )

    test('say so when there are none', async () => {
      api.profiles = [profile(1, 'Mine', true, { min_tech_match: 40 })]
      renderScreen('/?apart=weak')

      expect(await screen.findByText('No weak matches.')).toBeDefined()
      expect(screen.queryByRole('link', { name: 'Choose what goes here' })).toBeNull()
    })

    test('lead to say what they are, for a profile that sets nothing apart', async () => {
      api.profiles = [profile(1, 'Mine', true), profile(2, 'Other')]
      const { user, currentAddress } = renderScreen('/?profile=2')

      await user.click(await screen.findByRole('link', { name: 'Weak' }))
      expect(await screen.findByText(/^Nothing is set apart yet\./)).toBeDefined()
      await user.click(screen.getByRole('link', { name: 'Choose what goes here' }))

      expect(currentAddress()).toBe('/searches/2?profile=2')
      expect(await screen.findByRole('group', { name: /^Set apart/ })).toBeDefined()
    })

    test('are not offered for what was sent from LinkedIn, which no profile filters', async () => {
      renderScreen('/?handpicked=1')
      await screen.findByRole('link', { name: 'Dismissed' })

      expect(screen.queryByRole('link', { name: 'Weak' })).toBeNull()
    })
  })

  test('come from the address, so that reloading keeps them', async () => {
    renderScreen('/?profile=2&status=seen')

    const [only, ...rest] = await rows()

    expect(only).toContain('Seen one')
    expect(rest).toEqual([])
    const selector = screen.getByRole<HTMLSelectElement>('combobox', { name: 'Profile' })
    expect(selector.selectedOptions[0]?.text).toBe('Backend')
    expect(screen.getByRole('link', { name: 'Seen' }).getAttribute('aria-current')).toBe('page')
  })

  test('ignore an address that makes no sense', async () => {
    renderScreen('/?profile=mine&status=lost')

    expect(await rows()).toHaveLength(2)
  })
})

describe('the sources', () => {
  const selector = () => screen.findByRole<HTMLSelectElement>('combobox', { name: 'Source' })
  const options = async () => [...(await selector()).options].map((option) => option.text)

  beforeEach(() => {
    api.profiles = [profile(1, 'All postings', true), profile(2, 'Backend')]
    api.jobs = [
      posting({ id: 1, title: 'From Himalayas', sources: ['himalayas'] }),
      posting({ id: 2, title: 'From both', sources: ['getonboard', 'himalayas'] }),
      posting({ id: 3, title: 'From Get on Board', sources: ['getonboard'], status: 'seen' }),
      posting({ id: 4, title: 'Also from Himalayas', sources: ['himalayas'] }),
    ]
  })

  test('are offered with how many postings each one has in the list', async () => {
    renderScreen('/?status=new')
    await rows()

    expect(await options()).toEqual(['All sources', 'Get on Board (1)', 'Himalayas (3)'])
  })

  test('list only what the chosen one has, also if others list it', async () => {
    const { user, currentAddress } = renderScreen()
    await rows()

    await user.selectOptions(await selector(), 'getonboard')

    expect(currentAddress()).toBe('/?source=getonboard')
    const [both, only, ...rest] = await rows()
    expect(both).toContain('From both')
    expect(only).toContain('From Get on Board')
    expect(rest).toEqual([])
    expect(screen.getByText('2, all evaluated')).toBeDefined()
    // The others are still there to be chosen.
    expect(await options()).toContain('Himalayas (3)')

    await user.selectOptions(await selector(), 'All sources')
    expect(currentAddress()).toBe('/')
    expect(await rows()).toHaveLength(4)
  })

  test('stay when the tab or the profile changes', async () => {
    const { user, currentAddress } = renderScreen('/?source=getonboard')
    await rows()

    await user.click(screen.getByRole('link', { name: 'Seen' }))
    await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'Backend')

    expect(currentAddress()).toBe('/?profile=2&status=seen&source=getonboard')
  })

  test('are kept by dismissing: the next one is of the same source', async () => {
    const { user, currentAddress } = renderScreen('/jobs/2?source=getonboard')
    await rows()

    await user.click(await screen.findByRole('button', { name: 'Dismiss' }))

    expect(currentAddress()).toBe('/jobs/3?source=getonboard')
    expect(await options()).toEqual(['All sources', 'Get on Board (1)', 'Himalayas (2)'])
  })

  test('say so when the chosen one has nothing, and lead to the rest', async () => {
    const { user, currentAddress } = renderScreen('/?status=new&source=ashby')
    expect(await screen.findByText(/^Nothing from Ashby in this list\./)).toBeDefined()
    expect((await selector()).selectedOptions[0]?.text).toBe('Ashby (0)')

    await user.click(screen.getByRole('link', { name: 'Show all sources' }))

    expect(currentAddress()).toBe('/?status=new')
    expect(await rows()).toHaveLength(3)
  })

  test('are not offered for what was sent from LinkedIn', async () => {
    renderScreen('/?handpicked=1&source=getonboard')

    expect(await screen.findByText('Nothing sent from LinkedIn yet.')).toBeDefined()
    expect(screen.queryByRole('combobox', { name: 'Source' })).toBeNull()
  })
})

describe('whether a posting takes the country of the user', () => {
  const region_hint = 'Anywhere in the World'
  const place = (verdict: 'open' | 'check' | 'no', ...places: string[]) => ({
    verdict,
    places,
    quote: 'What it says.',
  })
  const years = (most: number) => ({ most, quotes: [`${most}+ years`] })

  beforeEach(() => {
    api.profiles = [
      profile(1, 'All postings', true),
      profile(2, 'Backend', false, { country: 'EC' }),
    ]
    api.marksPlacesFor = [2]
    api.jobs = [
      posting({ id: 1, region_hint, place: place('check', 'Canada', 'United States'), years: years(5) }),
      posting({ id: 2, region_hint, place: place('no', 'India') }),
      posting({ id: 3, region_hint, place: place('open', 'LATAM') }),
      posting({ id: 4, region_hint, years: years(3) }),
      posting({ id: 5, region_hint }),
      posting({ id: 6, years: years(1) }),
    ]
  })

  /** The second line of each row, after the company. */
  const seconds = async () => (await rows()).map((text) => text?.split('Acme')[1])

  test('is in its row, with the years it asks for', async () => {
    renderScreen('/?profile=2')

    expect(await seconds()).toEqual([
      '5+ yrs · Maybe only: Canada, United States',
      'Says no: India',
      'Open to you',
      '3+ yrs · Anywhere in the World',
      'Anywhere in the World',
      '1+ yrs',
    ])
    // Whole on hover: the column is narrow, and may cut it.
    expect(screen.getByTitle('5+ yrs · Maybe only: Canada, United States')).toBeDefined()
  })
})

describe('the postings sent from LinkedIn', () => {
  const selector = () => screen.findByRole<HTMLSelectElement>('combobox', { name: 'Profile' })

  beforeEach(() => {
    api.profiles = [profile(1, 'All postings', true), profile(2, 'Backend')]
    api.jobs = [
      posting({ id: 1, title: 'Fetched one' }),
      posting({ id: 2, title: 'Sent one', sources: ['linkedin'] }),
      posting({ id: 3, title: 'Sent and seen', status: 'seen', sources: ['getonboard', 'linkedin'] }),
    ]
  })

  test('are listed apart, after the profiles', async () => {
    const { user, currentAddress } = renderScreen('/?profile=2&status=new')
    await rows()
    expect([...(await selector()).options].map((option) => option.text)).toEqual([
      'All postings',
      'Backend',
      'Sent from LinkedIn',
      '+ Add a profile',
    ])

    await user.selectOptions(await selector(), 'Sent from LinkedIn')

    expect(currentAddress()).toBe('/?handpicked=1&status=new')
    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect((await rows())[0]).toContain('Sent one')
    expect(api.requests).toContain('GET /api/jobs?handpicked=true&status=new&size=2000')
  })

  test('have the same tabs, and no profile to edit', async () => {
    const { user, currentAddress } = renderScreen('/?handpicked=1')
    expect(await rows()).toHaveLength(2)
    expect((await selector()).selectedOptions[0]?.text).toBe('Sent from LinkedIn')
    expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull()

    await user.click(screen.getByRole('link', { name: 'Seen' }))

    expect(currentAddress()).toBe('/?handpicked=1&status=seen')
    await waitFor(async () => expect(await rows()).toHaveLength(1))
    expect((await rows())[0]).toContain('Sent and seen')
  })

  test('are left by choosing a profile', async () => {
    const { user, currentAddress } = renderScreen('/?handpicked=1&status=new')
    await rows()

    await user.selectOptions(await selector(), 'Backend')

    expect(currentAddress()).toBe('/?profile=2&status=new')
  })

  test('win over a profile in the same address', async () => {
    renderScreen('/?handpicked=1&profile=2')

    expect(await rows()).toHaveLength(2)
    expect((await selector()).selectedOptions[0]?.text).toBe('Sent from LinkedIn')
  })

  test('stay in the address of the one that is open', async () => {
    const { user, currentAddress } = renderScreen('/?handpicked=1')
    await rows()

    await user.click(screen.getByRole('link', { name: /Sent one/ }))

    expect(currentAddress()).toBe('/jobs/2?handpicked=1')
    expect(await rows()).toHaveLength(2)
  })

  test('are none until one is sent, whatever was fetched', async () => {
    api.jobs = []
    // Check sources brings nothing here.
    api.runs = []
    const { user } = renderScreen('/?handpicked=1')
    expect(await screen.findByText('Nothing sent from LinkedIn yet.')).toBeDefined()

    await user.click(screen.getByRole('link', { name: 'Dismissed' }))

    expect(await screen.findByText('No dismissed postings sent from LinkedIn.')).toBeDefined()
  })
})

describe('syncing', () => {
  test('disables the button, then shows what changed and the new postings', async () => {
    let finish = () => {}
    api.sync = async () => {
      await new Promise<void>((resolve) => (finish = resolve))
      api.jobs = [posting({ id: 1, title: 'Just fetched' })]
      api.runs = [run('getonboard', { finished_at: hoursAgo(0) })]
      return { body: api.summary({ new_postings: 24, closed_postings: 1, orphans_closed: 2 }) }
    }
    const { user } = renderScreen()
    await screen.findByText('Last checked 2 h ago.')

    await user.click(screen.getByRole('button', { name: 'Check sources' }))
    const button = await screen.findByRole<HTMLButtonElement>('button', { name: 'Checking' })
    expect(button.disabled).toBe(true)
    finish()

    // Closed and renamed postings are the same to whoever reads the list.
    expect(await screen.findByText('Last checked just now: 24 new, 3 closed.')).toBeDefined()
    expect((await rows())[0]).toContain('Just fetched')
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Check sources' }).disabled).toBe(false)
  })

  test('says when another sync is running', async () => {
    api.sync = () => ({ status: 409, body: { detail: 'a sync is already running' } })
    const { user } = renderScreen()

    await user.click(screen.getByRole('button', { name: 'Check sources' }))

    expect(await screen.findByText('A sync is already running')).toBeDefined()
  })

  describe('after coming back to the window', () => {
    afterEach(() => focusManager.setFocused(undefined))

    function comeBack() {
      act(() => focusManager.setFocused(false))
      act(() => focusManager.setFocused(true))
    }

    test('does not say that another sync is running once it ended', async () => {
      api.sync = () => ({ status: 409, body: { detail: 'a sync is already running' } })
      const { user } = renderScreen()
      await user.click(screen.getByRole('button', { name: 'Check sources' }))
      await screen.findByText('A sync is already running')

      api.runs = [run('getonboard', { finished_at: new Date(Date.now() + 5).toISOString() })]
      comeBack()

      expect(await screen.findByText('Last checked just now.')).toBeDefined()
    })

    test('says how old the last result is', async () => {
      const { user } = renderScreen()
      await screen.findByText('Last checked 2 h ago.')
      api.runs = [run('getonboard', { finished_at: hoursAgo(0) })]
      await user.click(screen.getByRole('button', { name: 'Check sources' }))
      await screen.findByText('Last checked just now: 0 new, 0 closed.')

      // Three hours later, as far as the screen can tell.
      api.runs = [run('getonboard', { finished_at: hoursAgo(3) })]
      comeBack()

      expect(await screen.findByText('Last checked 3 h ago: 0 new, 0 closed.')).toBeDefined()
    })
  })

  test('names the sources whose latest run failed, also after reloading', async () => {
    api.runs = [
      run('getonboard', { status: 'failed', error: 'TimeoutError: timed out' }),
      run('himalayas'),
      run('himalayas', { status: 'failed', error: 'an older failure' }),
    ]
    renderScreen()

    expect(await screen.findByText('Get on Board failed: TimeoutError: timed out')).toBeDefined()
    expect(screen.queryByText(/Himalayas failed/)).toBeNull()
  })
})
