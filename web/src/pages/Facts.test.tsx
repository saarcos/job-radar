import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { aboutUser, FakeApi, refusal } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

const field = (name: string | RegExp) => screen.findByRole<HTMLInputElement>('textbox', { name })
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const parts = () => screen.findByRole('navigation', { name: 'Resume' })

describe('the menu', () => {
  test('goes from the postings to the resume and back, and says where it is', async () => {
    const { user, currentAddress } = renderScreen('/?status=seen')
    // Looked up each time: every page has its own.
    const menu = () => within(screen.getByRole('navigation', { name: 'Main' }))
    const current = () => menu().getByRole('link', { current: 'page' }).textContent

    expect(current()).toBe('Postings')
    await user.click(menu().getByRole('link', { name: 'Resume' }))
    expect([currentAddress(), current()]).toEqual(['/resume', 'Resume'])
    expect(screen.queryByRole('button', { name: 'Sync' })).toBeNull()
    await user.click(menu().getByRole('link', { name: 'Postings' }))

    expect([currentAddress(), current()]).toEqual(['/', 'Postings'])
  })

  test('stays on Postings with one open', () => {
    renderScreen('/jobs/1')

    const menu = screen.getByRole('navigation', { name: 'Main' })
    expect(within(menu).getByRole('link', { current: 'page' }).textContent).toBe('Postings')
  })
})

describe('the resume', () => {
  test('shows why it could not load', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    renderScreen('/resume/profile')

    expect((await screen.findByRole('alert')).textContent).toBe('The API does not answer')
  })

  test('says that an address leads nowhere', async () => {
    renderScreen('/resume/hobbies')

    expect(await screen.findByText('Not found')).toBeDefined()
  })
})

describe('the profile', () => {
  test('is stored whole the first time, with null for what is left empty', async () => {
    const { user } = renderScreen('/resume')
    expect((await parts()).textContent).toContain('Not filled in yet')

    await user.click(within(await parts()).getByRole('link', { name: /Profile/ }))
    await user.type(await field('Full name'), 'Ada Example')
    await user.type(await field('Headline'), 'Backend developer')
    await user.type(await field('Location'), 'Lima, Peru')
    await user.type(await field('Email'), 'ada@example.com')
    await user.selectOptions(
      screen.getByRole('combobox', { name: 'Language you write it in' }),
      'English',
    )
    await user.click(button('Add a link'))
    await user.type(await field('Label of link 1'), 'GitHub')
    await user.type(await field('Address of link 1'), 'https://github.com')
    await user.click(button('Save'))

    expect((await screen.findByText('Saved')).getAttribute('role')).toBe('status')
    expect(api.saves).toEqual([
      {
        request: 'PUT /api/profile',
        body: aboutUser({ links: [{ label: 'GitHub', url: 'https://github.com' }] }),
      },
    ])
    expect((await parts()).textContent).toContain('Ada Example')
  })

  test('starts with what is stored', async () => {
    const stored = aboutUser({
      phone: '+51 1 555 0100',
      summary: 'Builds APIs.',
      facts_language: 'es',
      links: [{ label: 'GitHub', url: 'https://github.com' }],
    })
    api.facts.profile = stored
    const { user } = renderScreen('/resume/profile')

    await user.click(await screen.findByRole('button', { name: 'Save' }))

    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toEqual(stored)
  })

  test('can lose and reorder its links', async () => {
    const link = (label: string) => ({ label, url: `https://${label}.example` })
    api.facts.profile = aboutUser({ links: [link('one'), link('two'), link('three')] })
    const { user } = renderScreen('/resume/profile')
    await field('Full name')

    expect(button('Move link 1 up').disabled).toBe(true)
    expect(button('Move link 3 down').disabled).toBe(true)
    await user.click(button('Move link 3 up'))
    await user.click(button('Move link 1 down'))
    await user.click(button('Remove link 3'))
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toEqual(aboutUser({ links: [link('three'), link('one')] }))
  })

  test('is not sent without a field it needs', async () => {
    api.facts.profile = aboutUser()
    const { user } = renderScreen('/resume/profile')

    await user.clear(await field('Headline'))
    await user.click(button('Save'))

    expect((await field('Headline')).validity.valueMissing).toBe(true)
    expect(api.saves).toEqual([])
  })
})

describe('when a save fails', () => {
  test('each error is next to its field, until something changes', async () => {
    api.facts.profile = aboutUser({ links: [{ label: 'GitHub', url: 'https://github.com' }] })
    api.beforeSaving = () =>
      refusal(
        { loc: ['body', 'full_name'], type: 'string_too_short', msg: 'too short' },
        { loc: ['body', 'links', 0, 'url'], type: 'string_pattern_mismatch', msg: '^https' },
        { loc: ['body', 'summary'], type: 'another', msg: 'What the API said' },
      )
    const { user } = renderScreen('/resume/profile')
    const name = await field('Full name')
    await user.clear(name)
    await user.type(name, ' ')

    await user.click(button('Save'))

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. Fields to change: 3')
    const described = async (label: string) => {
      const ids = (await field(label)).getAttribute('aria-describedby')?.split(' ') ?? []
      return ids.map((id) => document.getElementById(id)?.textContent)
    }
    expect(await described('Full name')).toContain('Required')
    expect(await described('Address of link 1')).toContain('Start it with http:// or https://')
    expect(await described('Summary (optional)')).toContain('What the API said')
    expect(await described('Headline')).not.toContain('Required')

    await user.type(name, 'Ada')

    expect(screen.queryByText('Required')).toBeNull()
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('an error of the whole form is next to Save', async () => {
    api.facts.profile = aboutUser()
    api.beforeSaving = () =>
      refusal({ loc: ['body'], type: 'value_error', msg: 'Value error, it ends before it starts' })
    const { user } = renderScreen('/resume/profile')

    await user.click(await screen.findByRole('button', { name: 'Save' }))

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. It ends before it starts')
  })

  test('what was written stays, and can be sent again', async () => {
    api.facts.profile = aboutUser()
    api.beforeSaving = () => {
      throw new TypeError('Failed to fetch')
    }
    const { user } = renderScreen('/resume/profile')
    await user.type(await field('Headline'), ', Python')
    await user.click(button('Save'))
    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. The API does not answer')
    expect((await field('Headline')).value).toBe('Backend developer, Python')

    api.beforeSaving = () => {}
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.facts.profile?.headline).toBe('Backend developer, Python')
  })
})

describe('changes not saved yet', () => {
  test('are asked about before leaving, and kept or lost', async () => {
    api.facts.profile = aboutUser()
    const { user, currentAddress } = renderScreen('/resume/profile')
    await user.type(await field('Headline'), '!')
    const leave = () => user.click(screen.getByRole('link', { name: 'Postings' }))

    await leave()
    const question = await screen.findByRole('alertdialog', { name: 'Your changes are not saved' })
    expect(currentAddress()).toBe('/resume/profile')
    await user.click(within(question).getByRole('button', { name: 'Keep editing' }))

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect((await field('Headline')).value).toBe('Backend developer!')

    await leave()
    await user.click(await screen.findByRole('button', { name: 'Leave without saving' }))

    await waitFor(() => expect(currentAddress()).toBe('/'))
    expect(api.saves).toEqual([])
  })

  test('are not asked about when there are none, or they were undone or saved', async () => {
    api.facts.profile = aboutUser()
    const { user, currentAddress } = renderScreen('/resume/profile')
    const headline = await field('Headline')
    const closing = () => {
      const event = new Event('beforeunload', { cancelable: true })
      window.dispatchEvent(event)
      return event.defaultPrevented ? 'asks' : 'closes'
    }

    expect(closing()).toBe('closes')
    await user.type(headline, '!')
    expect(closing()).toBe('asks')
    await user.type(headline, '{Backspace}')
    expect(closing()).toBe('closes')
    await user.type(headline, '?')
    await user.click(button('Save'))
    await screen.findByText('Saved')
    expect(closing()).toBe('closes')

    await user.click(screen.getByRole('link', { name: 'Postings' }))
    expect(currentAddress()).toBe('/')
  })

  test('include what was written while the last ones were being saved', async () => {
    api.facts.profile = aboutUser()
    let finish = () => {}
    api.beforeSaving = () => new Promise<void>((resolve) => (finish = resolve))
    const { user } = renderScreen('/resume/profile')
    const headline = await field('Headline')
    await user.type(headline, ' 1')
    await user.click(button('Save'))
    expect(button('Saving').disabled).toBe(true)

    await user.type(headline, '2')
    finish()

    await waitFor(() => expect(button('Save').disabled).toBe(false))
    expect(api.facts.profile?.headline).toBe('Backend developer 1')
    expect(headline.value).toBe('Backend developer 12')
    expect(screen.queryByText('Saved')).toBeNull()
    await user.click(screen.getByRole('link', { name: 'Postings' }))
    expect(await screen.findByRole('alertdialog')).toBeDefined()
  })
})
