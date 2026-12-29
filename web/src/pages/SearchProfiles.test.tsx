import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import type { UserEvent } from '@testing-library/user-event'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import { FakeApi, posting, profile, refusal, suggestions } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

/** What is stored when only the name is filled in. */
const NEUTRAL = {
  include_keywords: [],
  exclude_keywords: [],
  exclude_seniority: [],
  seniority_levels: [],
  languages: null,
  max_age_days: 60,
  source_slugs: null,
  country: null,
  regions: [],
  beginner_keywords: [],
  min_tech_match: null,
    is_default: false,
}
/** With something in every field. */
const BACKEND = {
  include_keywords: ['back-end', 'python'],
  exclude_keywords: ['sales', 'customer support'],
  exclude_seniority: ['lead', 'líder'],
  seniority_levels: ['junior', 'semi_senior'],
  languages: ['en', 'es'],
  max_age_days: 30,
  source_slugs: ['getonboard'],
  country: 'PE',
  regions: ['americas', 'latam'],
  beginner_keywords: ['devops'],
  min_tech_match: 40,
  }

beforeEach(() => {
  api = new FakeApi()
  api.profiles = [profile(1, 'All postings', true), profile(2, 'Backend', false, BACKEND)]
  api.jobs = [posting({ id: 1, title: 'One' }), posting({ id: 2, title: 'Two' })]
  api.shownBy = { 2: [1] }
})

const field = (name: string | RegExp) => screen.findByRole<HTMLInputElement>('textbox', { name })
const percentage = () =>
  screen.findByRole<HTMLInputElement>('spinbutton', { name: /^Technologies in your resume/ })
const days = () =>
  screen.getByRole<HTMLInputElement>('spinbutton', { name: 'Days since it was published' })
const country = () => screen.getByRole<HTMLSelectElement>('combobox', { name: /^Country/ })
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name })
const group = (name: string) => screen.getByRole('group', { name })
const box = (inside: string, name: string) =>
  within(group(inside)).getByRole<HTMLInputElement>('checkbox', { name })
const boxes = (inside: string) =>
  within(group(inside))
    .getAllByRole<HTMLInputElement>('checkbox')
    .map(({ labels, checked }) => `${checked ? '[x]' : '[ ]'} ${labels?.[0]?.textContent}`)
const opensWith = () =>
  screen.queryByRole<HTMLInputElement>('checkbox', { name: 'Open Job Radar with this profile' })
const chosen = () =>
  screen.getByRole<HTMLSelectElement>('combobox', { name: 'Profile' }).selectedOptions[0]?.text
/** Choose to add a profile, the last option of the list of them. */
async function add(user: UserEvent) {
  await screen.findByRole('option', { name: '+ Add a profile' })
  await user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), '+ Add a profile')
}
const titles = () =>
  within(screen.getByRole('list', { name: 'Postings' }))
    .getAllByRole('link')
    .map((link) => /One|Two/.exec(link.textContent ?? '')?.[0])
/** What the count says, once it says it: its number is apart, larger. */
const counted = (text: string) =>
  waitFor(() => expect(screen.getByTestId('count').textContent).toBe(text))
const pressed = (name: string) => button(name).getAttribute('aria-pressed')
const words = () =>
  (api.saves.at(-1)?.body as { include_keywords: string[] } | undefined)?.include_keywords
const NO_REGION = /With no region marked, postings open to a whole region are left out/

describe('next to the profile', () => {
  const link = (name: string) => screen.findByRole('link', { name })
  const address = async (name: string) => (await link(name)).getAttribute('href')

  test('there is a way to edit it and to add another, with the filters', async () => {
    const { user, currentAddress } = renderScreen('/?profile=2&status=seen')

    expect(await address('Edit profile')).toBe('/searches/2?profile=2&status=seen')
    await add(user)
    expect(currentAddress()).toBe('/searches/new?profile=2&status=seen')
    // It is not one of them: the list is still that of the one chosen.
    expect(chosen()).toBe('Backend')
  })

  test('the one to edit is the default when none is chosen', async () => {
    const { user, currentAddress } = renderScreen()

    expect(await address('Edit profile')).toBe('/searches/1?profile=1')
    await add(user)
    expect(currentAddress()).toBe('/searches/new')
  })

  test('there is none to edit if the address has one that does not exist', async () => {
    renderScreen('/?profile=9')

    await screen.findByRole('option', { name: '+ Add a profile' })

    expect(screen.queryByRole('link', { name: 'Edit profile' })).toBeNull()
  })
})

describe('a new profile', () => {
  // It fills in the whole form: too long for the usual 5 s on a busy computer.
  test('is stored whole and chosen, and saving it again edits it', { timeout: 15_000 }, async () => {
    const { user, currentAddress } = renderScreen('/?profile=2')
    await add(user)
    expect(await screen.findByRole('heading', { name: 'New search profile' })).toBeDefined()
    // The list stays as it was while it is written.
    await waitFor(() => expect(titles()).toEqual(['One']))

    await user.type(await field('Name'), 'Frontend')
    await user.type(await field('Any other word'), 'react, front-end,')
    await user.click(box('Levels', 'Semi senior'))
    await user.click(box('Levels', 'Junior'))
    await user.selectOptions(country(), 'Peru')
    await user.click(box('Regions you belong to', 'South America'))
    await user.click(box('Regions you belong to', 'Latin America'))
    await user.click(box('Languages of the posting', 'Spanish'))
    await user.type(await field(/^Levels or positions/), 'lead, líder')
    await user.type(await field(/^Other words/), 'sales, customer support')
    await user.type(await field(/^Titles in fields/), 'devops, data engineer')
    await user.type(await percentage(), '40')
    await user.clear(days())
    await user.type(days(), '45')
    await user.click(await screen.findByRole('checkbox', { name: 'Himalayas' }))
    await user.click(button('Save'))

    const body = {
      name: 'Frontend',
      include_keywords: ['front-end', 'react'],
      exclude_keywords: ['sales', 'customer support'],
      exclude_seniority: ['lead', 'líder'],
      seniority_levels: ['junior', 'semi_senior'],
      languages: ['es'],
      max_age_days: 45,
      source_slugs: ['himalayas'],
      country: 'PE',
      regions: ['latam', 'south_america'],
      beginner_keywords: ['devops', 'data engineer'],
      min_tech_match: 40,
            is_default: false,
    }
    expect(api.saves).toEqual([{ request: 'POST /api/search-profiles', body }])
    await waitFor(() => expect(currentAddress()).toBe('/searches/3?profile=3'))
    expect(await screen.findByText('Saved')).toBeDefined()
    // The router moves in a transition: "Saved" can be on screen before the filters change.
    await waitFor(() => expect(chosen()).toBe('Frontend'))
    await waitFor(() => expect(titles()).toEqual(['One', 'Two']))

    await user.type(await field('Name'), '!')
    await user.click(button('Save'))

    expect(api.saves[1]).toEqual({
      request: 'PUT /api/search-profiles/3',
      body: { ...body, name: 'Frontend!' },
    })
  })

  test('with only a name filters nothing', async () => {
    const { user } = renderScreen('/searches/new')

    await user.type(await field('Name'), 'Anything')
    await user.click(button('Save'))

    expect(api.saves[0]?.body).toEqual({ ...NEUTRAL, name: 'Anything' })
  })

  test('keeps the tab it was written in', async () => {
    const { user, currentAddress } = renderScreen('/searches/new?status=seen')

    await user.type(await field('Name'), 'Mine')
    await user.click(button('Save'))

    await waitFor(() => expect(currentAddress()).toBe('/searches/3?profile=3&status=seen'))
  })

  test.each(['0', '3651', '1.5', ''])('is not sent with %j days', async (written) => {
    const { user } = renderScreen('/searches/new')
    await user.type(await field('Name'), 'Mine')

    fireEvent.change(days(), { target: { value: written } })
    await user.click(button('Save'))

    expect(days().validity.valid).toBe(false)
    expect(api.saves).toEqual([])
  })

  test('is not sent without a name, nor with one of only spaces', async () => {
    const { user } = renderScreen('/searches/new')

    await user.type(await field('Name'), '  ')
    await user.click(button('Save'))

    expect(api.saves).toEqual([])
  })
})

describe('what is stored', () => {
  test('is shown whole, and goes back whole when one thing changes', async () => {
    const { user } = renderScreen('/searches/2?profile=2')
    expect(await screen.findByRole('heading', { name: 'Edit search profile' })).toBeDefined()

    expect((await field('Name')).value).toBe('Backend')
    expect(pressed('Backend, 3 spellings')).toBe('true')
    expect(within(group('By role')).getByRole('button', { name: 'Remove back-end' })).toBeDefined()
    expect(
      within(group('Any other word')).getByRole('button', {
        name: 'Remove python',
      }),
    ).toBeDefined()
    expect(boxes('Levels')).toEqual([
      '[ ] No experience',
      '[x] Junior',
      '[x] Semi senior',
      '[ ] Senior',
      '[ ] Expert',
    ])
    expect(country().selectedOptions[0]?.text).toBe('Peru')
    expect(boxes('Regions you belong to')).toEqual([
      '[x] Americas',
      '[ ] North America',
      '[x] Latin America',
      '[ ] Central America',
      '[ ] South America',
      '[ ] Europe',
      '[ ] Europe, Middle East and Africa',
      '[ ] Asia',
      '[ ] Africa',
      '[ ] Oceania',
    ])
    expect(boxes('Languages of the posting')).toEqual(['[x] English', '[x] Spanish'])
    expect((await field(/^Levels or positions/)).value).toBe('lead, líder')
    expect((await field(/^Other words/)).value).toBe('sales, customer support')
    expect(days().value).toBe('30')
    await waitFor(() =>
      expect(boxes('Sources')).toEqual(['[x] Get on Board', '[ ] Himalayas']),
    )

    await user.type(await field('Name'), '!')
    await user.click(button('Save'))

    expect(api.saves).toEqual([
      {
        request: 'PUT /api/search-profiles/2',
        body: { ...BACKEND, name: 'Backend!', is_default: false },
      },
    ])
  })

  test('changes the list when it is saved', async () => {
    const { user } = renderScreen('/searches/2?profile=2')
    await field('Name')
    await waitFor(() => expect(titles()).toEqual(['One']))

    api.shownBy = { 2: [1, 2] }
    await user.click(box('Levels', 'Senior'))
    await user.click(button('Save'))

    await waitFor(() => expect(titles()).toEqual(['One', 'Two']))
  })

  test('that is not offered is shown as it is, and can be taken out', async () => {
    const odd = { seniority_levels: ['semi-senior'], source_slugs: ['remotive'], country: 'UK' }
    api.profiles = [profile(1, 'All postings', true), profile(2, 'Odd', false, odd)]
    const { user } = renderScreen('/searches/2?profile=2')
    await field('Name')

    expect(box('Levels', 'semi-senior').checked).toBe(true)
    expect(country().selectedOptions[0]?.text).toBe('UK')
    await user.click(box('Levels', 'semi-senior'))
    await user.click(box('Sources', 'remotive'))
    await user.selectOptions(country(), 'United Kingdom')
    await user.click(button('Save'))

    expect(api.saves[0]?.body).toEqual({ ...NEUTRAL, name: 'Odd', country: 'GB' })
  })

  test.each(['/searches/9', '/searches/nine'])('leads nowhere at %s', async (address) => {
    renderScreen(address)

    expect(await screen.findByText('Not found')).toBeDefined()
  })
})

describe('the words to look for', () => {
  beforeEach(() => {
    api.suggestions = () => ({
      body: suggestions({
        titles: ['Backend developer'],
        technologies: ['Python', 'Golang'],
      }),
    })
  })

  test('are offered from the resume and by role, and none comes marked', async () => {
    renderScreen('/searches/new')

    await screen.findByRole('button', { name: 'Backend developer' })

    expect(pressed('Backend developer')).toBe('false')
    expect(pressed('Backend, 3 spellings')).toBe('false')
    expect(pressed('QA, 2 spellings')).toBe('false')
    expect(pressed('Python')).toBe('false')
  })

  test('a role adds every spelling, and each one can be taken out', async () => {
    const { user } = renderScreen('/searches/new')
    await user.type(await field('Name'), 'Mine')

    await user.click(await screen.findByRole('button', { name: 'Backend, 3 spellings' }))
    expect(pressed('Backend, 3 spellings')).toBe('true')
    await user.click(button('Remove back end'))
    await user.click(button('Save'))

    expect(words()).toEqual(['back-end', 'backend'])
  })

  test('taking out the last spelling of a role unmarks it, as clicking it again', async () => {
    const { user } = renderScreen('/searches/new')
    await user.click(await screen.findByRole('button', { name: 'QA, 2 spellings' }))
    await user.click(button('Remove QA'))
    await user.click(button('Remove tester'))
    expect(pressed('QA, 2 spellings')).toBe('false')

    await user.click(button('QA, 2 spellings'))
    await user.click(button('QA, 2 spellings'))

    expect(pressed('QA, 2 spellings')).toBe('false')
    expect(screen.queryByRole('button', { name: 'Remove tester' })).toBeNull()
  })

  test('what is stored is shown in its group, whatever its case', async () => {
    renderScreen('/searches/2?profile=2')

    await waitFor(() => expect(pressed('Python')).toBe('true'))

    expect(pressed('Backend, 3 spellings')).toBe('true')
    expect(screen.queryByRole('button', { name: 'Remove python' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Remove backend' })).toBeNull()
  })

  test('saving what was opened keeps the same words, in any order they were', async () => {
    api.profiles = [
      profile(1, 'All postings', true),
      profile(2, 'Old', false, {
        include_keywords: ['python', 'back-end', 'Rust'],
      }),
    ]
    const { user } = renderScreen('/searches/2?profile=2')
    await waitFor(() => expect(pressed('Python')).toBe('true'))

    await user.click(button('Save'))

    expect(words()).toEqual(['Rust', 'back-end', 'python'])
  })

  test('any other word can be added, several at once, without saving', async () => {
    const { user } = renderScreen('/searches/new')
    await user.type(await field('Name'), 'Mine')

    await user.type(await field('Any other word'), 'golang, Rust{Enter}')

    expect(api.saves).toEqual([])
    expect((await field('Any other word')).value).toBe('')
    // One that is offered elsewhere is marked there.
    expect(pressed('Golang')).toBe('true')
    expect(
      within(group('Any other word')).getByRole('button', {
        name: 'Remove Rust',
      }),
    ).toBeDefined()
    await user.type(await field('Any other word'), 'rust, Elixir')
    await user.click(button('Add'))
    expect(
      within(group('Any other word')).getAllByRole('button', {
        name: /^Remove/,
      }),
    ).toHaveLength(2)
  })

  test('a word written and not added is saved too', async () => {
    const { user } = renderScreen('/searches/new')
    await user.type(await field('Name'), 'Mine')

    await user.type(await field('Any other word'), 'elixir')
    await user.click(button('Save'))

    expect(words()).toEqual(['elixir'])
  })

  test('without the suggestions, words can still be written, and it says why', async () => {
    api.suggestions = () => ({ status: 500, body: {} })
    const { user } = renderScreen('/searches/new')
    await user.type(await field('Name'), 'Mine')

    expect(
      await screen.findByText('The suggestions could not be read. The API answered 500'),
    ).toBeDefined()
    await user.type(await field('Any other word'), 'python')
    await user.click(button('Save'))

    expect(words()).toEqual(['python'])
  })
})

describe('the count', () => {
  test('says how many postings it would show, before it is saved', async () => {
    api.preview = ({ include_keywords }) => ({
      body: { matching: include_keywords.length === 0 ? 2 : 1, total: 2 },
    })
    const { user } = renderScreen('/searches/new')
    await counted('2 of 2 postings match')

    await user.click(await screen.findByRole('button', { name: 'Backend, 3 spellings' }))

    await counted('1 of 2 postings match')
    expect(api.previews.at(-1)).toEqual({
      include_keywords: ['back end', 'back-end', 'backend'],
      exclude_keywords: [],
      exclude_seniority: [],
      seniority_levels: [],
      languages: null,
      max_age_days: 60,
      source_slugs: null,
      country: null,
      regions: [],
      beginner_keywords: [],
      min_tech_match: null,
          })
    expect(api.saves).toEqual([])
  })

  test('says plainly when it cannot count', async () => {
    api.preview = () => ({ status: 500, body: {} })
    renderScreen('/searches/new')

    expect(await screen.findByText('Not counted. The API answered 500')).toBeDefined()
  })

  test('says when there are no postings yet', async () => {
    api.preview = () => ({ body: { matching: 0, total: 0 } })
    renderScreen('/searches/new')

    expect(await screen.findByText('No postings yet. Check sources fetches them.')).toBeDefined()
  })
})

describe('the region', () => {
  test('is asked for with a country, because it is not deduced', async () => {
    const { user } = renderScreen('/searches/new')
    await field('Name')
    expect(screen.queryByText(NO_REGION)).toBeNull()

    await user.selectOptions(country(), 'Peru')
    expect(screen.getByText(NO_REGION)).toBeDefined()
    await user.click(box('Regions you belong to', 'Latin America'))

    expect(screen.queryByText(NO_REGION)).toBeNull()
  })

  test('can be left out', async () => {
    const { user } = renderScreen('/searches/new')

    await user.type(await field('Name'), 'Mine')
    await user.selectOptions(country(), 'Peru')
    await user.click(button('Save'))

    expect(api.saves[0]?.body).toEqual({ ...NEUTRAL, name: 'Mine', country: 'PE' })
  })
})

describe('the profile it opens with', () => {
  const OPENS = /Job Radar opens with this profile/

  test('says so, and can be neither unset nor deleted', async () => {
    renderScreen('/searches/1?profile=1')

    expect(await screen.findByText(OPENS)).toBeDefined()
    expect(opensWith()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })

  test('is still that one after editing it', async () => {
    const { user } = renderScreen('/searches/1?profile=1')

    await user.type(await field('Name'), '!')
    await user.click(button('Save'))

    expect(await screen.findByText('Saved')).toBeDefined()
    expect(api.saves[0]?.body).toEqual({ ...NEUTRAL, name: 'All postings!', is_default: true })
  })

  test('changes by marking another one', async () => {
    const { user } = renderScreen('/searches/2?profile=2')
    await field('Name')

    await user.click(opensWith()!)
    // Only marked: it is not that one until it is saved.
    expect(opensWith()?.checked).toBe(true)
    await user.click(button('Save'))

    expect(await screen.findByText(OPENS)).toBeDefined()
    expect(opensWith()).toBeNull()
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
    expect(api.profiles.map(({ is_default }) => is_default)).toEqual([false, true])
  })
})

describe('changes not saved yet', () => {
  test('are asked about before choosing another profile', async () => {
    const { user, currentAddress } = renderScreen('/searches/2?profile=2')
    await user.type(await field('Name'), '!')

    const choose = () =>
      user.selectOptions(screen.getByRole('combobox', { name: 'Profile' }), 'All postings')
    await choose()
    await user.click(within(screen.getByRole('alertdialog')).getByText('Keep editing'))
    expect((await field('Name')).value).toBe('Backend!')
    expect(chosen()).toBe('Backend')

    await choose()
    await user.click(screen.getByText('Leave without saving'))

    expect(currentAddress()).toBe('/?profile=1')
    expect(api.saves).toEqual([])
  })

  test('are none after marking and unmarking', async () => {
    const { user, currentAddress } = renderScreen('/searches/2?profile=2')
    await field('Name')

    // The first of two: unmarked and marked again, it is now the last one.
    await user.click(box('Levels', 'Junior'))
    await user.click(box('Levels', 'Junior'))
    await user.click(screen.getByRole('link', { name: 'Seen' }))

    expect(currentAddress()).toBe('/?profile=2&status=seen')
  })
})

describe('when the API does not answer', () => {
  /** Nothing answers at these addresses from now on. */
  function silence(addresses: RegExp) {
    const answer = fetch
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
      addresses.test(input)
        ? Promise.reject(new TypeError('Failed to fetch'))
        : answer(input, init),
    )
  }

  test('it says so in place of the form', async () => {
    silence(/search-profiles/)
    renderScreen('/searches/2?profile=2')

    expect((await screen.findByRole('alert')).textContent).toBe('The API does not answer')
  })

  test('what was written stays, and can be sent again', async () => {
    const { user } = renderScreen('/searches/2?profile=2')
    await user.type(await field('Name'), '!')
    const answer = fetch
    silence(/./)

    await user.click(button('Save'))
    expect(await screen.findByText('Not saved. The API does not answer')).toBeDefined()
    expect((await field('Name')).value).toBe('Backend!')
    vi.stubGlobal('fetch', answer)
    await user.click(button('Save'))

    expect(await screen.findByText('Saved')).toBeDefined()
    await waitFor(() => expect(titles()).toEqual(['One']))
  })

  test('the sources that are not there say why, and the marked one stays', async () => {
    silence(/sources/)
    renderScreen('/searches/2?profile=2')
    await field('Name')

    expect(
      await within(group('Sources')).findByText(
        'The sources could not be read. The API does not answer',
      ),
    ).toBeDefined()
    expect(boxes('Sources')).toEqual(['[x] getonboard'])
  })
})

describe('when it cannot be saved', () => {
  test('each error is next to its field', async () => {
    api.beforeSaving = () =>
      refusal(
        { loc: ['body', 'seniority_levels', 0], type: 'literal_error', msg: 'Not a level' },
        { loc: ['body', 'max_age_days'], type: 'less_than_equal', msg: 'Too many days' },
      )
    const { user } = renderScreen('/searches/2?profile=2')
    await field('Name')

    await user.click(button('Save'))

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. Fields to change: 2')
    expect(within(group('Levels')).getByText('Not a level')).toBeDefined()
    expect(days().getAttribute('aria-invalid')).toBe('true')
    expect(screen.getByText('Too many days')).toBeDefined()
  })
})

describe('deleting', () => {
  test('asks first, and goes to the default profile in the same tab', async () => {
    const { user, currentAddress } = renderScreen('/searches/2?profile=2&status=new')
    await user.type(await field('Name'), '!')
    await user.click(button('Delete'))
    const question = 'Delete this search profile? It cannot be undone.'
    expect(await screen.findByRole('alertdialog', { name: question })).toBeDefined()

    await user.click(button('Delete it'))

    await waitFor(() => expect(currentAddress()).toBe('/?status=new'))
    await waitFor(() => expect(titles()).toEqual(['One', 'Two']))
    expect(chosen()).toBe('All postings')
    expect(api.saves).toEqual([{ request: 'DELETE /api/search-profiles/2' }])
    // Its list is not asked for again: the API would log that it is not there.
    const after = api.requests.slice(api.requests.indexOf('DELETE /api/search-profiles/2'))
    expect(after.filter((request) => request.includes('profile_id=2'))).toEqual([])
    expect(screen.queryByRole('alert')).toBeNull()
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  test('is not offered for what is not stored yet', async () => {
    renderScreen('/searches/new')

    await field('Name')

    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})
