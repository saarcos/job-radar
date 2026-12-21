import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test, vi } from 'vitest'

import {
  aboutUser,
  certification,
  degree,
  FakeApi,
  job,
  project,
  refusal,
  skills,
} from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

beforeEach(() => {
  api = new FakeApi()
})

const field = (name: string | RegExp) => screen.findByRole<HTMLInputElement>('textbox', { name })
const button = (name: string | RegExp) => screen.getByRole<HTMLButtonElement>('button', { name })
const parts = () => screen.findByRole('navigation', { name: 'Parts of your resume' })
/** A month has no role of its own; nor can it be typed outside a browser. */
const month = (label: string) => screen.getByLabelText<HTMLInputElement>(label)
const pick = (label: string, value: string) =>
  fireEvent.change(month(label), { target: { value } })
/** At the end of its list: it stays in place, to not lose the focus. */
const atTheEnd = (name: string) => button(name).getAttribute('aria-disabled') === 'true'
const bullets = () =>
  screen
    .getAllByRole<HTMLTextAreaElement>('textbox', { name: /^Bullet \d+$/ })
    .map((bullet) => bullet.value)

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
  test('can be downloaded as a PDF once there is a profile', async () => {
    api.facts.profile = aboutUser()
    renderScreen('/resume')

    const link = await screen.findByRole('link', { name: 'Download PDF' })

    expect(link.getAttribute('href')).toBe('/api/resume-versions/base.pdf')
    expect(link.hasAttribute('download')).toBe(true)
  })

  test('has nothing to download without a profile', async () => {
    api.facts.profile = null
    renderScreen('/resume')

    const link = await screen.findByRole('link', {
      name: 'Download PDF',
      description: 'Nothing to print yet. It starts with your name.',
    })
    expect(link.getAttribute('aria-disabled')).toBe('true')
    expect(link.hasAttribute('href')).toBe(false)
  })

  test('shows why it could not load', async () => {
    vi.stubGlobal('fetch', () => Promise.reject(new TypeError('Failed to fetch')))
    renderScreen('/resume/profile')

    expect((await screen.findByRole('alert')).textContent).toBe('The API does not answer')
  })

  test.each(['/resume/hobbies', '/resume/experiences/9', '/resume/experiences/nine'])(
    'says that %s leads nowhere',
    async (address) => {
      api.facts.experiences = [job(1)]
      renderScreen(address)

      expect(await screen.findByText('Not found')).toBeDefined()
    },
  )

  test('lists its parts, each with its items in order', async () => {
    api.facts = {
      ...api.facts,
      profile: aboutUser(),
      experiences: [
        job(2, { company: 'Globex', role: 'Lead' }, ['Built 3 APIs']),
        job(1, { company: 'Initech' }),
      ],
      projects: [
        project(1, { name: 'Radar', kind: 'Personal project' }, ['One']),
        project(2, {}, ['Two']),
      ],
      education: [degree(1, { degree: 'Computer Science' })],
      skills: skills({ Backend: ['Go', 'Python'], Tools: ['Git'] }),
      certifications: [certification(1, { name: 'Cloud Basics' })],
    }
    renderScreen('/resume')

    const links = within(await parts()).getAllByRole('link').slice(1)
    expect(links.map((link) => [link.textContent, link.getAttribute('href')])).toEqual([
      ['Profile: Ada ExampleBackend developer', '/resume/profile'],
      ['Add a job', '/resume/experiences/new'],
      ['GlobexLead', '/resume/experiences/2'],
      ['InitechDeveloperNo bullets yet', '/resume/experiences/1'],
      ['Add a project', '/resume/projects/new'],
      ['RadarPersonal project', '/resume/projects/1'],
      ['Project 2', '/resume/projects/2'],
      ['Add a degree', '/resume/education/new'],
      ['Computer ScienceExample University', '/resume/education/1'],
      ['Skills: Backend, Tools3 skills', '/resume/skills'],
      ['Add a certification', '/resume/certifications/new'],
      ['Cloud BasicsAcme', '/resume/certifications/1'],
    ])
  })
})

describe('the terminal, with nothing open', () => {
  const says = async () =>
    (await screen.findByRole('region', { name: 'Your terminal says' })).textContent
      ?.replace(/\s+/g, ' ')
      .trim()
  const skillsNext =
    'Start with Skills. Anything listed there is something your resume may claim.'

  test('counts what there is, and says what is missing', async () => {
    api.facts = {
      ...api.facts,
      profile: aboutUser(),
      experiences: [job(1, {}, ['One']), job(2, {}, ['Two']), job(3)],
      projects: [project(1, {}, ['One'])],
    }
    renderScreen('/resume')

    expect(await says()).toBe(
      `Three jobs, one with no bullets. One project. Certifications: none. Optional. The evaluator doesn't miss what it never saw. ${skillsNext}`,
    )
  })

  test('leaves the joke out when it would not fit', async () => {
    api.facts = {
      ...api.facts,
      profile: aboutUser(),
      experiences: [job(1)],
      projects: [project(1), project(2)],
    }
    renderScreen('/resume')

    expect(await says()).toBe(
      `One job, with no bullets. Two projects, two with no bullets. Certifications: none. ${skillsNext}`,
    )
  })

  test('counts beyond ten in digits, and the certifications', async () => {
    api.facts = {
      ...api.facts,
      profile: aboutUser(),
      experiences: Array.from({ length: 11 }, (_, id) => job(id, {}, ['One'])),
      projects: [],
      certifications: [certification(1), certification(2)],
    }
    renderScreen('/resume')

    expect(await says()).toBe(`11 jobs. No projects. Certifications: two. ${skillsNext}`)
  })

  test('sends to Skills, and the focus with it', async () => {
    api.facts.profile = aboutUser()
    const { user, currentAddress } = renderScreen('/resume')

    await user.click(await screen.findByRole('link', { name: 'Start with Skills' }))

    const form = within(await screen.findByRole('form', { name: 'Skills' }))
    expect(currentAddress()).toBe('/resume/skills')
    expect(document.activeElement).toBe(form.getByRole('heading', { name: 'Skills' }))
  })

  test('sends to the profile first when there is none', async () => {
    api.facts = { ...api.facts, profile: null, experiences: [job(1, {}, ['One'])] }
    renderScreen('/resume')

    expect(await says()).toContain('Start with your name. Without it, there is nothing to print.')
    expect(
      screen.getByRole('link', { name: 'Start with your name' }).getAttribute('href'),
    ).toBe('/resume/profile')
  })

  test('has a blank sheet, and the way to the welcome, with nothing written', async () => {
    api.facts = {
      profile: aboutUser(),
      experiences: [],
      projects: [],
      education: [],
      skills: [],
      certifications: [certification(1)],
    }
    const { user, currentAddress } = renderScreen('/resume')
    expect(await screen.findByRole('img', { name: /a finished resume sticking out/ })).toBeDefined()

    // Not entering with nothing, which goes to the welcome by itself.
    api.facts = { ...api.facts, profile: null }
    await user.click(within(await parts()).getByRole('link', { name: /Certification 1/ }))
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(await screen.findByRole('button', { name: 'Delete it' }))

    expect(await screen.findByRole('img', { name: /a blank sheet sticking out/ })).toBeDefined()
    expect(await says()).toBe(
      "Nothing here yet. I can't help with nothing. Start with your resume. A PDF, your own words, or 6 forms.",
    )
    await user.click(screen.getByRole('link', { name: 'Start with your resume' }))
    expect(currentAddress()).toBe('/welcome')
  })
})

describe('what has no bullets', () => {
  test('is stamped to review, until it has one', async () => {
    api.facts.experiences = [job(1, { company: 'Globex' })]
    const { user } = renderScreen('/resume/experiences/1')
    const line = within(await parts()).getByRole('link', { name: /Globex/ })
    expect(within(line).getByText('No bullets yet')).toBeDefined()
    expect(within(line).getByRole('img', { name: 'Stamp: to review' })).toBeDefined()

    await user.click(button('Add a bullet'))
    await user.keyboard('Built 3 APIs')
    await user.click(button('Save'))

    await waitFor(() => expect(within(line).queryByText('No bullets yet')).toBeNull())
    expect(within(line).queryByRole('img')).toBeNull()
  })
})

describe('the form of a part', () => {
  test.each([
    ['/resume/profile', 'Profile', /^The headline is read first/],
    ['/resume/experiences/1', 'Edit job', /^One verb, one technology, one number/],
    ['/resume/projects/new', 'New project', /^Say who uses it, and how many/],
    ['/resume/education/new', 'New degree', /^The degree and the date/],
    ['/resume/skills', 'Skills', /^Anything you list here/],
    ['/resume/certifications/new', 'New certification', /^Add the address where each one/],
  ])('has the advice of the terminal: %s', async (address, title, advice) => {
    api.facts.experiences = [job(1)]
    renderScreen(address)

    const terminal = await screen.findByRole('region', { name: 'Your terminal says' })
    expect(within(terminal).getByRole('status').textContent).toMatch(advice)
    expect(screen.getByRole('form', { name: title })).toBeDefined()
  })

  test('takes the focus to its title for a new item, and not from the index', async () => {
    api.facts.experiences = [job(1, { company: 'Globex' })]
    const { user } = renderScreen('/resume')
    const line = within(await parts()).getByRole('link', { name: /Globex/ })
    await user.click(line)
    await screen.findByRole('heading', { name: 'Edit job' })
    expect(document.activeElement).toBe(line)

    await user.click(within(await parts()).getByRole('link', { name: 'Add a job' }))

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'New job' })),
    )
  })
})

describe('the profile', () => {
  test('is stored whole the first time, with null for what is left empty', async () => {
    api.facts.profile = null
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
    // Only the address is printed: the label is not asked, and is its site.
    expect(screen.queryByRole('textbox', { name: /^Label/ })).toBeNull()
    expect(
      screen.getByRole('group', {
        name: 'Links',
        description:
          'Your profiles and your portfolio, such as https://github.com/ada. The resume prints them without https://.',
      }),
    ).toBeDefined()
    await user.type(await field('Address of link 1'), 'https://www.github.com/ada')
    await user.click(button('Save'))

    expect((await screen.findByText('Saved')).getAttribute('role')).toBe('status')
    expect(api.saves).toEqual([
      {
        request: 'PUT /api/profile',
        body: aboutUser({ links: [{ label: 'github.com', url: 'https://www.github.com/ada' }] }),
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

  test('keeps the label of a link until its address changes', async () => {
    api.facts.profile = aboutUser({
      links: [
        { label: 'GitHub', url: 'https://github.com/ada' },
        { label: 'Blog', url: 'https://ada.example' },
      ],
    })
    const { user } = renderScreen('/resume/profile')
    const address = await field('Address of link 2')

    await user.clear(address)
    await user.type(address, 'https://blog.example/ada')
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toEqual(
      aboutUser({
        links: [
          { label: 'GitHub', url: 'https://github.com/ada' },
          { label: 'blog.example', url: 'https://blog.example/ada' },
        ],
      }),
    )
  })

  test('can lose and reorder its links', async () => {
    const link = (label: string) => ({ label, url: `https://${label}.example` })
    api.facts.profile = aboutUser({ links: [link('one'), link('two'), link('three')] })
    const { user } = renderScreen('/resume/profile')
    await field('Full name')

    expect(atTheEnd('Move link 1 up')).toBe(true)
    expect(atTheEnd('Move link 3 down')).toBe(true)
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
    expect(question.textContent).toContain(
      'What you wrote here is stored only when you save it. The rest of your resume stays.',
    )
    await user.keyboard('{Escape}')

    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('link', { name: 'Postings' }))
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

describe('a new job', () => {
  beforeEach(() => {
    api.facts.experiences = []
  })

  test('is stored whole, and saving it again edits it', async () => {
    const { user, currentAddress } = renderScreen('/resume')
    await user.click(within(await parts()).getByRole('link', { name: 'Add a job' }))

    await user.type(await field('Role'), 'Lead')
    await user.type(await field('Company'), 'Globex')
    pick('Start', '2022-01')
    pick('End', '2023-06')
    await user.type(await field('Technologies (optional)'), 'Python, FastAPI')
    await user.click(button('Add a bullet'))
    await user.keyboard('Built 3 APIs')
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(currentAddress()).toBe('/resume/experiences/1')
    expect(within(await parts()).getByRole('link', { name: /Globex/ })).toBeDefined()

    await user.type(await field('Location (optional)'), 'Remote')
    await user.click(button('Save'))

    await waitFor(() => expect(api.facts.experiences[0]?.location).toBe('Remote'))
    const body = {
      role: 'Lead',
      company: 'Globex',
      location: null,
      start_date: '2022-01',
      end_date: '2023-06',
      stack: ['Python', 'FastAPI'],
      bullets: ['Built 3 APIs'],
    }
    expect(api.saves).toEqual([
      { request: 'POST /api/experiences', body },
      { request: 'PUT /api/experiences/1', body: { ...body, location: 'Remote' } },
    ])
  })

  async function writeOne(user: ReturnType<typeof renderScreen>['user']) {
    await user.type(await field('Role'), 'Lead')
    await user.type(await field('Company'), 'Globex')
    pick('Start', '2022-01')
    await user.click(screen.getByRole('checkbox', { name: 'I work here now' }))
  }

  test('keeps what was written while it was being stored', async () => {
    let finish = () => {}
    api.beforeSaving = () => new Promise<void>((resolve) => (finish = resolve))
    const { user, currentAddress } = renderScreen('/resume/experiences/new')
    await writeOne(user)
    await user.click(button('Save'))

    await user.type(await field('Company'), ' Corp')
    finish()

    await waitFor(() => expect(currentAddress()).toBe('/resume/experiences/1'))
    expect((await field('Company')).value).toBe('Globex Corp')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(api.facts.experiences[0]?.company).toBe('Globex')
  })

  test('leaves the next one empty', async () => {
    const { user } = renderScreen('/resume/experiences/new')
    await writeOne(user)
    await user.click(button('Save'))
    await screen.findByText('Saved')

    await user.click(within(await parts()).getByRole('link', { name: 'Add a job' }))

    await waitFor(async () => expect((await field('Company')).value).toBe(''))
    expect(screen.queryByText('Saved')).toBeNull()
  })

  test('is not lost by adding another one', async () => {
    const { user } = renderScreen('/resume/experiences/new')
    await writeOne(user)

    await user.click(within(await parts()).getByRole('link', { name: 'Add a job' }))

    expect(await screen.findByRole('alertdialog')).toBeDefined()
    expect((await field('Company')).value).toBe('Globex')
  })
})

describe('what is stored', () => {
  const did = ['Built 3 APIs', 'Cut costs 30%']
  test.each([
    [
      'experiences' as const,
      job(
        1,
        { role: 'Lead', location: 'Remote', end_date: '2024-02', stack: ['Go (a, b)', 'SQL'] },
        did,
      ),
    ],
    ['experiences' as const, job(1)],
    [
      'projects' as const,
      project(
        1,
        {
          kind: 'Personal project',
          repo_url: 'https://code.example',
          live_url: 'https://radar.example',
          stack: ['React'],
        },
        did,
      ),
    ],
    ['projects' as const, project(1)],
    ['education' as const, degree(1, { location: 'Lima', graduation_date: '2022-12' })],
    ['education' as const, degree(1)],
    [
      'certifications' as const,
      certification(1, { issued_date: '2021-01', url: 'https://certs.example/1' }),
    ],
    ['certifications' as const, certification(1)],
  ])('is what its form starts with: %s %#', async (section, item) => {
    api.facts = { ...api.facts, [section]: [item] }
    const { user } = renderScreen(`/resume/${section}/1`)

    await user.click(await screen.findByRole('button', { name: 'Save' }))

    await screen.findByText('Saved')
    const { id, ...body } = { ...item, ...('bullets' in item && { bullets: textsOf(item) }) }
    expect(api.saves).toEqual([{ request: `PUT /api/${section}/${id}`, body }])
  })

  const textsOf = (item: { bullets: { text: string }[] }) => item.bullets.map(({ text }) => text)

  test('changes with the item that is open', async () => {
    api.facts.experiences = [job(1, { company: 'Globex' }), job(2, { company: 'Initech' })]
    const { user } = renderScreen('/resume/experiences/1')
    expect((await field('Company')).value).toBe('Globex')

    await user.click(within(await parts()).getByRole('link', { name: /Initech/ }))

    await waitFor(async () => expect((await field('Company')).value).toBe('Initech'))
  })
})

describe('the current job', () => {
  test('has no end, and any other needs one', async () => {
    api.facts.experiences = [job(1, { end_date: null })]
    const { user } = renderScreen('/resume/experiences/1')
    const now = await screen.findByRole<HTMLInputElement>('checkbox', { name: 'I work here now' })
    expect(now.checked).toBe(true)
    expect(screen.queryByLabelText('End')).toBeNull()

    await user.click(now)
    await user.click(button('Save'))

    expect(month('End').validity.valueMissing).toBe(true)
    expect(api.saves).toEqual([])

    pick('End', '2024-05')
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.facts.experiences[0]?.end_date).toBe('2024-05')
  })
})

describe('the bullets of a job', () => {
  beforeEach(() => {
    api.facts.experiences = [job(1, {}, ['Built 3 APIs', 'Cut costs 30%'])]
  })

  test('go on to the next one with Enter, and the empty ones are not sent', async () => {
    const { user } = renderScreen('/resume/experiences/1')

    await user.click(await field('Bullet 1'))
    await user.keyboard('{End}{Enter}Led 2 people{Enter}')

    expect(bullets()).toEqual(['Built 3 APIs', 'Led 2 people', '', 'Cut costs 30%'])
    expect(document.activeElement).toBe(await field('Bullet 3'))
    await user.click(button('Save'))
    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toMatchObject({
      bullets: ['Built 3 APIs', 'Led 2 people', 'Cut costs 30%'],
    })
    expect(bullets()).toHaveLength(3)
  })

  test('are split where Enter is pressed', async () => {
    const { user } = renderScreen('/resume/experiences/1')

    await user.type(await field('Bullet 1'), '{Enter}', {
      initialSelectionStart: 5,
      initialSelectionEnd: 6,
    })

    expect(bullets()).toEqual(['Built', '3 APIs', 'Cut costs 30%'])
    expect(document.activeElement).toBe(await field('Bullet 2'))
    expect((await field('Bullet 2')).selectionStart).toBe(0)
  })

  test('come out of a pasted list, one each', async () => {
    const { user } = renderScreen('/resume/experiences/1')
    await user.click(await field('Bullet 2'))
    await user.keyboard('{End}')

    await user.paste('• Led 2 people\n• Wrote the\nmanual')

    const pasted = ['Led 2 people', 'Wrote the manual']
    expect(bullets()).toEqual(['Built 3 APIs', 'Cut costs 30%', ...pasted])
    // To go on writing after it.
    expect(document.activeElement).toBe(await field('Bullet 4'))
    expect((await field('Bullet 4')).selectionStart).toBe('Wrote the manual'.length)
  })

  test('are pasted in place when it is only a part of one', async () => {
    const { user } = renderScreen('/resume/experiences/1')
    await user.click(await field('Bullet 1'))
    await user.keyboard('{End}')

    await user.paste(' in Python')

    expect(bullets()).toEqual(['Built 3 APIs in Python', 'Cut costs 30%'])
  })

  test('can be moved and removed', async () => {
    const { user } = renderScreen('/resume/experiences/1')
    await field('Bullet 1')

    await user.click(button('Move bullet 2 up'))
    expect(bullets()).toEqual(['Cut costs 30%', 'Built 3 APIs'])
    await user.click(button('Remove bullet 1'))

    expect(bullets()).toEqual(['Built 3 APIs'])
  })
})

describe('deleting', () => {
  test('asks first, and goes back to the list', async () => {
    api.facts.experiences = [job(1, { company: 'Globex' }, ['One', 'Two']), job(2)]
    const { user, currentAddress } = renderScreen('/resume/experiences/1')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))

    const question = 'Delete this job and its 2 bullets? It cannot be undone.'
    const dialog = await screen.findByRole('alertdialog', { name: question })
    await user.click(within(dialog).getByRole('button', { name: 'Keep it' }))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(button('Delete'))
    await user.keyboard('{Enter}{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(button('Delete'))
    expect(api.saves).toEqual([])

    // What was written and not saved goes with it: there is nothing to ask.
    await user.type(await field('Company'), '!')
    await user.click(button('Delete'))
    await user.click(await screen.findByRole('button', { name: 'Delete it' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume'))
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(api.saves).toEqual([{ request: 'DELETE /api/experiences/1' }])
    await waitFor(async () => expect(document.activeElement).toBe(await parts()))
    await waitFor(async () =>
      expect(within(await parts()).queryByRole('link', { name: /Globex/ })).toBeNull(),
    )
  })

  test.each([
    ['projects' as const, project(1, {}, ['One']), 'Delete this project and its bullet?'],
    ['education' as const, degree(1), 'Delete this degree?'],
  ])('says what is lost: %s', async (section, item, question) => {
    api.facts = { ...api.facts, [section]: [item] }
    const { user } = renderScreen(`/resume/${section}/1`)

    await user.click(await screen.findByRole('button', { name: 'Delete' }))

    expect(
      await screen.findByRole('alertdialog', { name: `${question} It cannot be undone.` }),
    ).toBeDefined()
  })

  test('says why it could not, and leaves everything as it was', async () => {
    api.facts.experiences = [job(1)]
    api.beforeSaving = () => ({ status: 500, body: {} })
    const { user, currentAddress } = renderScreen('/resume/experiences/1')
    await user.click(await screen.findByRole('button', { name: 'Delete' }))
    await user.click(await screen.findByRole('button', { name: 'Delete it' }))

    expect((await screen.findByRole('alert')).textContent).toBe('Not deleted. The API answered 500')
    expect(currentAddress()).toBe('/resume/experiences/1')
  })

  test('is not offered for what is not stored yet', async () => {
    renderScreen('/resume/experiences/new')

    await field('Role')
    expect(screen.queryByRole('button', { name: 'Delete' })).toBeNull()
  })
})

describe('the skills', () => {
  const sent = (groups: Record<string, string[]>) =>
    skills(groups).map(({ category, name }) => ({ category, name }))

  test('are written by group, and stored one by one', async () => {
    const { user } = renderScreen('/resume')
    const link = within(await parts()).getByRole('link', { name: /Skills/ })
    expect(link.textContent).toBe('Skills: Not filled in yetWhat your resume may claim')
    await user.click(link)

    await user.click(await screen.findByRole('button', { name: 'Add a group' }))
    await user.keyboard('Backend')
    await user.type(await field('Skills of group 1'), 'Go, Python')
    await user.click(button('Add a group'))
    await user.keyboard('Languages')
    await user.type(await field('Skills of group 2'), 'English (work, 2 years)')
    await user.click(button('Save'))

    await screen.findByText('Saved')
    const body = sent({ Backend: ['Go', 'Python'], Languages: ['English (work, 2 years)'] })
    expect(api.saves).toEqual([{ request: 'PUT /api/skills', body }])
    expect(link.textContent).toBe('Skills: Backend, Languages3 skills')
  })

  test('can have a group renamed, moved and removed', async () => {
    api.facts.skills = skills({ Backend: ['Go', 'Python'], Tools: ['Git'], Cloud: ['AWS'] })
    const { user } = renderScreen('/resume/skills')

    await user.type(await field('Title of group 1'), ' and data')
    await user.click(button('Move group 3 up'))
    await user.click(button('Remove group 3'))
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toEqual(
      sent({ 'Backend and data': ['Go', 'Python'], Cloud: ['AWS'] }),
    )
  })

  test('with the same title become one group', async () => {
    api.facts.skills = skills({ Backend: ['Go'], Tools: ['Git'] })
    const { user } = renderScreen('/resume/skills')

    await user.click(await screen.findByRole('button', { name: 'Add a group' }))
    await user.keyboard('Backend ')
    await user.type(await field('Skills of group 3'), 'Python')
    await user.click(button('Save'))

    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toEqual(sent({ Backend: ['Go', 'Python'], Tools: ['Git'] }))
    expect((await field('Skills of group 1')).value).toBe('Go, Python')
    expect(screen.queryByRole('textbox', { name: 'Title of group 3' })).toBeNull()
  })

  test('are not stored without a title, nor with one of only spaces', async () => {
    const { user } = renderScreen('/resume/skills')
    await user.click(await screen.findByRole('button', { name: 'Add a group' }))
    await user.keyboard('  ')
    await user.type(await field('Skills of group 1'), 'Python')

    await user.click(button('Save'))

    expect((await field('Title of group 1')).validity.valueMissing).toBe(true)
    expect(api.saves).toEqual([])
  })
})

describe('the order of a list', () => {
  beforeEach(() => {
    api.facts.experiences = [
      job(1, { company: 'Globex' }),
      job(2, { company: 'Initech' }),
      job(3, { company: 'Hooli' }),
    ]
  })
  const companies = async () =>
    within(await parts())
      .getAllByRole('link', { name: /Developer/ })
      .map((link) => link.textContent?.replace(/Developer.*/, ''))

  test('is changed with the arrows, and stored at once', async () => {
    const { user } = renderScreen('/resume')
    await parts()
    expect([atTheEnd('Move Globex up'), atTheEnd('Move Globex down')]).toEqual([true, false])
    expect([atTheEnd('Move Hooli up'), atTheEnd('Move Hooli down')]).toEqual([false, true])

    await user.click(button('Move Hooli up'))

    await waitFor(async () => expect(await companies()).toEqual(['Globex', 'Hooli', 'Initech']))
    expect(api.saves).toEqual([{ request: 'PUT /api/experiences/order', body: [1, 3, 2] }])
  })

  test('is changed with the keyboard, without losing the place', async () => {
    const { user } = renderScreen('/resume')
    await parts()
    button('Move Hooli up').focus()

    await user.keyboard('{Enter}')
    await waitFor(async () => expect(await companies()).toEqual(['Globex', 'Hooli', 'Initech']))
    await user.keyboard('{Enter}')
    await waitFor(async () => expect(await companies()).toEqual(['Hooli', 'Globex', 'Initech']))
    // It is the first one: there is nothing else to do.
    await user.keyboard('{Enter}')

    expect(document.activeElement).toBe(button('Move Hooli up'))
    expect(api.saves).toHaveLength(2)
  })

  test.each([
    ['projects' as const, [project(1, { name: 'One' }), project(2, { name: 'Two' })]],
    ['education' as const, [degree(1, { degree: 'One' }), degree(2, { degree: 'Two' })]],
    [
      'certifications' as const,
      [certification(1, { name: 'One' }), certification(2, { name: 'Two' })],
    ],
  ])('can be changed in %s too', async (section, items) => {
    api.facts = { ...api.facts, [section]: items }
    const { user } = renderScreen('/resume')
    await parts()

    await user.click(button('Move One down'))

    await waitFor(() => expect(api.facts[section].map(({ id }) => id)).toEqual([2, 1]))
  })

  test('has no arrows with only one item', async () => {
    api.facts.experiences = [job(1, { company: 'Globex' })]
    renderScreen('/resume')
    await parts()

    expect(screen.queryByRole('button', { name: /^Move/ })).toBeNull()
  })

  test('leaves the open form as it is', async () => {
    const { user, currentAddress } = renderScreen('/resume/experiences/1')
    await user.type(await field('Company'), ' Corp')

    await user.click(button('Move Globex down'))

    await waitFor(async () => expect(await companies()).toEqual(['Initech', 'Globex', 'Hooli']))
    expect((await field('Company')).value).toBe('Globex Corp')
    expect(currentAddress()).toBe('/resume/experiences/1')
    expect(screen.queryByRole('alertdialog')).toBeNull()
  })

  test('is read again when it had changed somewhere else', async () => {
    const { user } = renderScreen('/resume')
    await parts()
    api.facts = { ...api.facts, experiences: api.facts.experiences.slice(0, 2) }

    await user.click(button('Move Hooli up'))

    expect((await screen.findByRole('alert')).textContent).toBe(
      'Not moved. The list has changed since it was read; reload it and try again',
    )
    expect(await companies()).toEqual(['Globex', 'Initech'])
  })

  test('ignores an arrow while the last one is being stored', async () => {
    let finish = () => {}
    api.beforeSaving = () => new Promise<void>((resolve) => (finish = resolve))
    const { user } = renderScreen('/resume')
    await parts()

    await user.click(button('Move Hooli up'))
    await user.click(button('Move Hooli up'))
    finish()

    await waitFor(async () => expect(await companies()).toEqual(['Globex', 'Hooli', 'Initech']))
    expect(api.saves).toHaveLength(1)
  })
})
