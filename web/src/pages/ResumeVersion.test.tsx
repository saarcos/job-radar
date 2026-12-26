import { screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'

import type { Content, Facts, Issue, ResumeVersionDetail } from '../api/client'
import {
  aboutUser,
  FakeApi,
  job,
  localModel,
  posting,
  project,
  refusal,
  spend,
  version,
} from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

const bullet = (id: number, text: string) => ({ id, text, added: false })

const FACTS: Facts = {
  profile: aboutUser({
    headline: 'Desarrolladora',
    summary: 'Construyo APIs.',
    facts_language: 'es',
  }),
  experiences: [
    job(1, {
      company: 'Acme',
      role: 'Desarrolladora',
      bullets: [bullet(1, 'Diseñé la API.'), bullet(2, 'Migré la base.'), bullet(3, 'Probé todo.')],
    }),
    job(2, { company: 'Initech', bullets: [bullet(4, 'Atendí soporte.')] }),
  ],
  projects: [
    project(1, { name: 'Tienda', bullets: [bullet(5, 'Armé el carrito.')] }),
    project(2, { name: 'Blog', bullets: [bullet(6, 'Escribí el editor.')] }),
  ],
  education: [],
  skills: [],
  certifications: [],
}

const CONTENT: Content = {
  headline: 'Backend Engineer',
  summary: 'I build APIs.',
  experiences: [
    {
      id: 1,
      bullets: [
        { source_id: 'exp:2', text: 'Migrated the database.' },
        { source_id: 'exp:1', text: 'Designed the API.' },
      ],
    },
    { id: 2, bullets: [] },
  ],
  projects: [{ id: 2, bullets: [{ source_id: 'proj:6', text: 'Wrote the editor.' }] }],
  skills_highlighted: [],
  translations: [{ original: 'Desarrolladora', translation: 'Developer' }],
  interest: '',
}

const issue = (
  severity: Issue['severity'],
  field: string,
  message: string,
  about: Partial<Issue> = {},
): Issue => ({ severity, code: 'code', field, message, elsewhere: false, ...about })

/** The version 7 with something found in it. */
const found = (issues: Issue[], fields: Partial<ResumeVersionDetail> = {}) =>
  version({
    id: 7,
    facts: FACTS,
    content: CONTENT,
    validation: { ok: issues.every(({ severity }) => severity === 'warning'), issues },
    ...fields,
  })

/** What the terminal and the evaluator say. */
const terminal = async () =>
  (await screen.findByTestId('terminal-words')).textContent.trim().replace(/\s+/g, ' ')
const evaluator = () => screen.getByTestId('evaluator-line').textContent

beforeEach(() => {
  api = new FakeApi()
  api.jobs = [
    posting({
      id: 1,
      company: 'Globex',
      title: 'Backend Engineer',
      description_md: '## Requirements\n\n- Python',
    }),
  ]
  api.versions = [version({ id: 7, facts: FACTS, content: CONTENT })]
})

const ADDED = 'Added by you. It is in this version only, not in your resume.'

/** The resume with a bullet that the user added to Acme, which may say something else since. */
function withAdded(wrote: string, says = wrote): Pick<ResumeVersionDetail, 'facts' | 'content'> {
  const [acme, ...others] = FACTS.experiences
  const [first, ...rest] = CONTENT.experiences
  const fact = { id: 9, text: wrote, added: true }
  return {
    facts: { ...FACTS, experiences: [{ ...acme!, bullets: [...acme!.bullets, fact] }, ...others] },
    content: {
      ...CONTENT,
      experiences: [
        { ...first!, bullets: [...first!.bullets, { source_id: 'exp:9', text: says }] },
        ...rest,
      ],
    },
  }
}

const region = (name: string) => screen.findByRole('region', { name })
const field = (name: string) => screen.findByRole<HTMLInputElement>('textbox', { name })

/** A box, what it has, and what is said of it below: its original, its issues, how it changed. */
function said(box: HTMLElement): string[] {
  const about = (box.getAttribute('aria-describedby') ?? '').split(' ')
  return [
    (box as HTMLInputElement).value,
    ...about.flatMap((id) => {
      const element = document.getElementById(id)
      const lines = [...(element?.querySelectorAll('p') ?? [])]
      return lines.length > 0 ? lines.map((line) => line.textContent) : [element?.textContent ?? '']
    }),
  ]
}

/** The bullets of a job or a project in the resume, each as said() reads it. */
const bulletsOf = (entry: HTMLElement) => within(entry).getAllByRole('textbox').map(said)

/** The bullets of a job or a project left out, each with what is said of it. */
const leftOut = (entry: HTMLElement) =>
  within(within(entry).getByRole('list', { name: 'Left out' }))
    .getAllByRole('listitem')
    .map((item) => [...item.querySelectorAll('p')].map((line) => line.textContent))

/** The Add button of a bullet left out. */
const add = (entry: HTMLElement, text: string) => {
  const item = within(within(entry).getByRole('list', { name: 'Left out' }))
    .getByText(text)
    .closest('li')
  if (!item) throw new Error(`${text} is not left out`)
  return within(item).getByRole('button', { name: `Add: ${text}` })
}

describe('a resume adapted to a posting', () => {
  test('shows each bullet over its original, and what was left out', async () => {
    renderScreen('/resume-versions/7')

    const acme = await region('Acme Desarrolladora')
    expect(bulletsOf(acme)).toEqual([
      ['Migrated the database.', 'Original: Migré la base.'],
      ['Designed the API.', 'Original: Diseñé la API.'],
    ])
    expect(leftOut(acme)).toEqual([['Probé todo.']])
    const initech = await region('Initech Developer')
    expect(within(initech).queryByRole('textbox')).toBeNull()
    expect(leftOut(initech)).toEqual([['Atendí soporte.']])
    // Only the chosen projects are printed.
    expect(await region('Blog')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Tienda' })).toBeNull()
  })

  test('shows the headline, the summary and the translations over the originals', async () => {
    renderScreen('/resume-versions/7')

    expect(said(await field('Headline'))).toEqual(['Backend Engineer', 'Original: Desarrolladora'])
    expect(said(await field('Summary (optional)'))).toEqual([
      'I build APIs.',
      'Original: Construyo APIs.',
    ])
    expect((await field('Desarrolladora')).value).toBe('Developer')
  })

  test('shows each issue above, with the way to it, and next to what it is about', async () => {
    api.versions = [
      found([
        issue('warning', 'headline', '"Senior" is in no role nor in your headline.', {
          found: 'Senior',
        }),
        issue('blocking', 'exp:1', '40 is not in the original bullet.', { found: '40' }),
        issue('warning', 'exp:3', 'This bullet belongs to another job; it is not printed.', {
          code: 'misplaced_bullet',
        }),
        issue('blocking', 'translation:Desarrolladora', 'Kotlin is not in "Desarrolladora".', {
          found: 'Kotlin',
        }),
        issue('warning', 'skill:9', 'No skill of your facts has id 9; it is ignored.'),
      ]),
    ]
    const { user } = renderScreen('/resume-versions/7')

    const items = async (name: string) =>
      within(await screen.findByRole('list', { name })).getAllByRole('listitem')
    const texts = (list: HTMLElement[]) => list.map((item) => item.textContent)
    expect(texts(await items('It says what your facts do not'))).toEqual([
      'Bullet 2, Acme: 40 is not in the original bullet.',
      'Translation of "Desarrolladora": Kotlin is not in "Desarrolladora".',
    ])
    expect(texts(await items('Worth a look'))).toEqual([
      'Headline: "Senior" is in no role nor in your headline.',
      'Bullet left out, Acme: This bullet belongs to another job; it is not printed.',
      'Skill 9: No skill of your facts has id 9; it is ignored.',
    ])
    // The last one is nowhere below.
    expect(screen.queryByRole('link', { name: 'Skill 9' })).toBeNull()
    expect(screen.getByText('The validator found 5 issues.')).toBeDefined()
    expect(screen.getByText('None of this stops the download.')).toBeDefined()

    const acme = await region('Acme Desarrolladora')
    expect(bulletsOf(acme)[1]).toEqual([
      'Designed the API.',
      'Original: Diseñé la API.',
      'It says what your facts do not',
      '40 is not in the original bullet.',
      "Line 2 says '40'. Your file doesn't. I'm flagging my own work. Please don't tell the evaluator.",
    ])
    expect(leftOut(acme)[0]).toContain('This bullet belongs to another job; it is not printed.')
    expect(said(await field('Headline'))).toContain(
      '"Senior" is in no role nor in your headline.',
    )
    expect(said(await field('Desarrolladora'))).toContain(
      "The translation says 'Kotlin'. Your file doesn't. I wrote that, not you.",
    )

    await user.click(screen.getByRole('link', { name: 'Bullet 2, Acme' }))
    expect(document.activeElement).toBe(within(acme).getByRole('textbox', { name: 'Bullet 2' }))
    await user.click(screen.getByRole('link', { name: 'Translation of "Desarrolladora"' }))
    expect(document.activeElement).toBe(await field('Desarrolladora'))
  })

  test('says in which language the originals are', async () => {
    renderScreen('/resume-versions/7')

    const original = await screen.findByText('Diseñé la API.')
    expect(original.closest('[lang]')?.getAttribute('lang')).toBe('es')
    expect(screen.getByText('Probé todo.').closest('[lang]')?.getAttribute('lang')).toBe('es')
  })

  test('says when the validator found nothing', async () => {
    renderScreen('/resume-versions/7')

    expect(await screen.findByText(/every number and named technology is in your facts/)).toBeDefined()
    expect(screen.queryByText('None of this stops the download.')).toBeNull()
    expect(screen.getByText(/Nothing else is checked/)).toBeDefined()
  })

  test('says when it was written before resumes were checked', async () => {
    api.versions = [version({ id: 7, validation: null })]
    renderScreen('/resume-versions/7')

    expect(await screen.findByText(/Not checked: it was written before/)).toBeDefined()
    expect(await terminal()).toBe(
      "I wrote this before I had a checker. Read it like you don't trust me.",
    )
  })

  test('offers its PDF with its pages, next to the posting', async () => {
    api.versions = [version({ id: 7, pages: 2 })]
    renderScreen('/resume-versions/7')

    expect(await screen.findByRole('heading', { name: 'Resume for Globex' })).toBeDefined()
    const pdf = screen.getByRole<HTMLAnchorElement>('link', { name: 'Download PDF' })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(screen.getByText('2 pages')).toBeDefined()
    const back = screen.getByRole<HTMLAnchorElement>('link', { name: 'Back to the posting' })
    expect(back.getAttribute('href')).toBe('/jobs/1')
    const posting = screen.getByRole('complementary', { name: 'Posting' })
    expect(within(posting).getByRole('heading', { name: 'Requirements' })).toBeDefined()
  })

  test('says that a version does not exist', async () => {
    renderScreen('/resume-versions/99')

    expect((await screen.findByRole('alert')).textContent).toBe('Resume version 99 not found')
  })
})

describe('compared with the version before', () => {
  const before = (fields: Partial<Content> = {}, facts = FACTS) =>
    version({
      id: 5,
      created_at: '2026-12-15T10:00:00Z',
      facts,
      content: {
        ...CONTENT,
        headline: 'Backend Developer',
        experiences: [
          {
            id: 1,
            bullets: [
              { source_id: 'exp:1', text: 'Designed the API.' },
              { source_id: 'exp:3', text: 'Tested everything.' },
            ],
          },
          { id: 2, bullets: [] },
        ],
        projects: [{ id: 1, bullets: [] }],
        ...fields,
      },
    })

  test('marks what is new, what changed and what is no longer in it', async () => {
    // In Spanish, and so not the one before in English.
    const spanish = version({ id: 6, language: 'es', facts: FACTS, content: CONTENT })
    api.versions.push(before(), spanish)
    renderScreen('/resume-versions/7')

    expect(await screen.findByText('Compared with the version of Dec 15, 2026.')).toBeDefined()
    expect(said(await field('Headline'))).toContain('Before: Backend Developer')
    const acme = await region('Acme Desarrolladora')
    expect(bulletsOf(acme)).toEqual([
      ['Migrated the database.', 'Original: Migré la base.', 'New since the previous version'],
      ['Designed the API.', 'Original: Diseñé la API.'],
    ])
    expect(leftOut(acme)).toEqual([['Probé todo.', 'In the previous version']])
    expect((await region('Blog')).textContent).toContain('New since the previous version')
    expect(screen.getByText('No longer in it: Tienda.')).toBeDefined()
  })

  test('tells the jobs that came and went', async () => {
    api.versions = [
      version({
        id: 7,
        facts: FACTS,
        content: { ...CONTENT, experiences: CONTENT.experiences.slice(0, 1) },
      }),
      before({ experiences: [{ id: 2, bullets: [] }] }),
    ]
    renderScreen('/resume-versions/7')

    expect(await screen.findByText('No longer in it: Initech, Tienda.')).toBeDefined()
    expect((await region('Acme Desarrolladora')).textContent).toContain(
      'New since the previous version',
    )
  })

  test('compares with one that lacks the bullets added since', async () => {
    const { facts, content } = withAdded('Trained 4 developers.')
    api.versions = [version({ id: 7, facts, content }), before()]
    renderScreen('/resume-versions/7')

    expect(await screen.findByText('Compared with the version of Dec 15, 2026.')).toBeDefined()
    expect(bulletsOf(await region('Acme Desarrolladora')).at(-1)).toEqual([
      'Trained 4 developers.',
      ADDED,
      'New since the previous version',
    ])
  })

  test('does not compare with a version made from other facts', async () => {
    const edited = { ...FACTS, profile: aboutUser({ headline: 'Otra cosa' }) }
    api.versions.push(before({}, edited))
    renderScreen('/resume-versions/7')

    expect(
      await screen.findByText(
        'Not compared with the version of Dec 15, 2026: your facts changed since.',
      ),
    ).toBeDefined()
    expect(screen.queryByText(/Before:/)).toBeNull()
  })
})

describe('edited by hand', () => {
  const save = () => screen.getByRole('button', { name: 'Save' })

  test('saves every text that was changed, all at once', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const rewrite = async (box: HTMLElement, text: string) => {
      await user.clear(box)
      if (text) await user.type(box, text)
    }

    await rewrite(await field('Headline'), 'API Engineer')
    await rewrite(await field('Summary (optional)'), '')
    const acme = await region('Acme Desarrolladora')
    await rewrite(within(acme).getByRole('textbox', { name: 'Bullet 2' }), 'Designed the public API.')
    await rewrite(await field('Desarrolladora'), 'Engineer')
    await user.click(save())

    expect((await screen.findByText('Saved')).getAttribute('role')).toBe('status')
    expect(api.saves).toEqual([
      {
        request: 'PUT /api/resume-versions/7',
        body: {
          ...CONTENT,
          headline: 'API Engineer',
          summary: '',
          experiences: [
            {
              id: 1,
              bullets: [
                { source_id: 'exp:2', text: 'Migrated the database.' },
                { source_id: 'exp:1', text: 'Designed the public API.' },
              ],
            },
            { id: 2, bullets: [] },
          ],
          translations: [{ original: 'Desarrolladora', translation: 'Engineer' }],
          // It was not changed.
          interest: null,
        },
      },
    ])
  })

  test('moves and removes bullets, and adds back those left out as the user wrote them', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')
    const initech = await region('Initech Developer')

    await user.click(within(acme).getByRole('button', { name: 'Move bullet 2 up' }))
    await user.click(within(acme).getByRole('button', { name: 'Remove bullet 2' }))
    // Back with the others left out, in the order of the facts.
    expect(leftOut(acme)).toEqual([['Migré la base.'], ['Probé todo.']])
    await user.click(add(acme, 'Probé todo.'))
    await user.click(add(initech, 'Atendí soporte.'))

    expect(bulletsOf(acme).map(([text]) => text)).toEqual(['Designed the API.', 'Probé todo.'])
    expect(leftOut(acme)).toEqual([['Migré la base.']])
    expect(within(initech).queryByRole('list', { name: 'Left out' })).toBeNull()
    await user.click(save())
    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toMatchObject({
      experiences: [
        {
          id: 1,
          bullets: [
            { source_id: 'exp:1', text: 'Designed the API.' },
            { source_id: 'exp:3', text: 'Probé todo.' },
          ],
        },
        { id: 2, bullets: [{ source_id: 'exp:4', text: 'Atendí soporte.' }] },
      ],
    })
  })

  /** The names of the jobs or of the projects in the resume, in order. */
  const entriesOf = async (part: string) =>
    within(await region(part))
      .getAllByRole('heading', { level: 4 })
      .map((title) => title.textContent)
  const button = (name: string) => screen.getByRole('button', { name })

  test('puts the jobs in another order, and leaves some out', async () => {
    const { user } = renderScreen('/resume-versions/7')
    expect(await entriesOf('Experience')).toEqual(['Acme', 'Initech'])

    await user.click(button('Move Initech, Developer up'))
    expect(await entriesOf('Experience')).toEqual(['Initech', 'Acme'])
    await user.click(button('Leave out Acme, Desarrolladora'))

    expect(await entriesOf('Experience')).toEqual(['Initech'])
    const out = screen.getByRole('list', { name: 'Jobs left out' })
    expect(within(out).getByRole('listitem').textContent).toContain('Acme')
    // One alone has nowhere to go.
    expect(screen.queryByRole('button', { name: /^Move Initech/ })).toBeNull()
    await user.click(save())
    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toMatchObject({ experiences: [{ id: 2, bullets: [] }] })
  })

  test('puts in a project that the model left out, as the user wrote it', async () => {
    const { user } = renderScreen('/resume-versions/7')
    expect(await entriesOf('Projects')).toEqual(['Blog'])

    await user.click(button('Add: Tienda'))

    expect(await entriesOf('Projects')).toEqual(['Blog', 'Tienda'])
    expect(bulletsOf(await region('Tienda'))).toEqual([
      ['Armé el carrito.', 'Original: Armé el carrito.'],
    ])
    expect(screen.queryByRole('list', { name: 'Projects left out' })).toBeNull()
    await user.click(save())
    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toMatchObject({
      projects: [
        CONTENT.projects[0],
        { id: 1, bullets: [{ source_id: 'proj:5', text: 'Armé el carrito.' }] },
      ],
    })
  })

  test('offers the projects even if the resume has none', async () => {
    api.versions = [version({ id: 7, facts: FACTS, content: { ...CONTENT, projects: [] } })]
    renderScreen('/resume-versions/7')

    const out = await screen.findByRole('list', { name: 'Projects left out' })
    expect(
      within(out)
        .getAllByRole('listitem')
        .map((item) => [...item.querySelectorAll('p')].map((line) => line.textContent)),
    ).toEqual([
      ['Tienda', '1 bullet'],
      ['Blog', '1 bullet'],
    ])
  })

  test('gives back what was left out as it was', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await user.type(
      within(await region('Blog')).getByRole('textbox', { name: 'Bullet 1' }),
      ' Twice.',
    )

    await user.click(button('Leave out Blog'))
    await user.click(button('Add: Blog'))

    expect(bulletsOf(await region('Blog')).map(([text]) => text)).toEqual([
      'Wrote the editor. Twice.',
    ])
  })

  test('adds a bullet of the user', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')

    await user.click(within(acme).getByRole('button', { name: 'Add a bullet' }))
    await user.keyboard('Trained 4 developers.')

    expect(bulletsOf(acme).at(-1)).toEqual(['Trained 4 developers.', ADDED])
    await user.click(save())
    await screen.findByText('Saved')
    expect(api.saves[0]?.body).toMatchObject({
      experiences: [
        {
          id: 1,
          bullets: [
            ...CONTENT.experiences[0]!.bullets,
            { source_id: '', text: 'Trained 4 developers.' },
          ],
        },
        { id: 2, bullets: [] },
      ],
    })
    const saved = await region('Acme Desarrolladora')
    expect(bulletsOf(saved).at(-1)).toEqual(['Trained 4 developers.', ADDED])
    expect(leftOut(saved)).toEqual([['Probé todo.']])
  })

  test('goes on with the same bullet when it is written while it is saved', async () => {
    let answer = () => {}
    api.beforeSaving = () => new Promise((resolve) => (answer = () => resolve(undefined)))
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')
    await user.click(within(acme).getByRole('button', { name: 'Add a bullet' }))
    await user.keyboard('Trained 4')
    await user.click(save())

    await user.type(within(acme).getByRole('textbox', { name: 'Bullet 3' }), ' developers.')
    answer()
    await waitFor(() => expect(leftOut(acme)).toEqual([['Probé todo.']]))
    api.beforeSaving = () => undefined
    await user.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Saved')

    const added = api.versions[0]!.facts.experiences[0]!.bullets.filter(({ added }) => added)
    expect(added).toHaveLength(1)
    expect(api.saves.at(-1)?.body).toMatchObject({
      experiences: [
        {
          bullets: [
            {},
            {},
            { source_id: `exp:${added[0]!.id}`, text: 'Trained 4 developers.' },
          ],
        },
        {},
      ],
    })
  })

  test('gives back an added bullet as the user wrote it once it was saved without it', async () => {
    api.versions = [
      version({ id: 7, ...withAdded('Trained 4 developers.', 'Coached 40 developers.') }),
    ]
    const { user } = renderScreen('/resume-versions/7')

    await user.click(await screen.findByRole('button', { name: 'Leave out Acme, Desarrolladora' }))
    await user.click(save())
    await screen.findByText('Saved')
    await user.click(button('Add: Acme, Desarrolladora'))

    expect(bulletsOf(await region('Acme Desarrolladora')).at(-1)).toEqual([
      'Trained 4 developers.',
      ADDED,
    ])
  })

  test('goes on with the same bullet when its job is left out while it is saved', async () => {
    let answer = () => {}
    api.beforeSaving = () => new Promise((resolve) => (answer = () => resolve(undefined)))
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')
    await user.click(within(acme).getByRole('button', { name: 'Add a bullet' }))
    await user.keyboard('Trained 4')
    await user.click(save())
    await user.type(within(acme).getByRole('textbox', { name: 'Bullet 3' }), ' developers.')
    await user.click(button('Leave out Acme, Desarrolladora'))
    answer()
    await waitFor(() => expect(api.versions[0]!.edited_at).not.toBeNull())
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Saving' })).toBeNull())

    api.beforeSaving = () => undefined
    await user.click(button('Add: Acme, Desarrolladora'))
    await user.click(save())
    await screen.findByText('Saved')

    const added = api.versions[0]!.facts.experiences[0]!.bullets.filter(({ added }) => added)
    expect(added).toHaveLength(1)
    const said_ = bulletsOf(await region('Acme Desarrolladora')).map(([text]) => text)
    expect(said_).toContain('Trained 4 developers.')
  })

  test('shows what the user wrote when a model has reworded it since', async () => {
    api.versions = [
      version({ id: 7, ...withAdded('Trained 4 developers.', 'Coached 4 developers.') }),
    ]
    renderScreen('/resume-versions/7')

    expect(bulletsOf(await region('Acme Desarrolladora')).at(-1)).toEqual([
      'Coached 4 developers.',
      ADDED,
      'Original: Trained 4 developers.',
    ])
  })

  test('has no way to what was found in a job that was left out', async () => {
    api.versions = [found([issue('blocking', 'exp:1', '40 is not in the original bullet.')])]
    const { user } = renderScreen('/resume-versions/7')
    await screen.findByRole('link', { name: 'Bullet 2, Acme' })

    await user.click(button('Leave out Acme, Desarrolladora'))

    const found_ = screen.getByRole('list', { name: 'It says what your facts do not' })
    expect(found_.textContent).toContain('Bullet left out, Acme')
    expect(within(found_).queryByRole('link')).toBeNull()
  })

  test('shows what was found in what was saved', async () => {
    api.checks = ({ headline }) => ({
      ok: false,
      issues: [issue('blocking', 'headline', `"${headline}" names Kotlin.`)],
    })
    const { user } = renderScreen('/resume-versions/7')

    await user.type(await field('Headline'), ' with Kotlin')
    await user.click(save())

    await waitFor(async () =>
      expect(said(await field('Headline'))).toContain(
        '"Backend Engineer with Kotlin" names Kotlin.',
      ),
    )
    expect(screen.getByText(/; edited on /)).toBeDefined()
  })

  test('shows each error of a save next to its field', async () => {
    api.beforeSaving = () =>
      refusal({
        loc: ['body', 'experiences', 0, 'bullets', 1, 'text'],
        type: 'string_too_short',
        msg: 'String should have at least 1 character',
      })
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')
    const second = within(acme).getByRole('textbox', { name: 'Bullet 2' })

    await user.clear(second)
    await user.type(second, ' ')
    await user.click(save())

    expect((await screen.findByRole('alert')).textContent).toBe('Not saved. Fields to change: 1')
    expect(said(second)).toContain('Required')
    expect(said(within(acme).getByRole('textbox', { name: 'Bullet 1' }))).not.toContain('Required')
  })

  test('waits for the changes to be saved before downloading or regenerating', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const pdf = () => screen.getByRole('link', { name: 'Download PDF' })
    const regenerate = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Regenerate' })

    await user.type(await field('Headline'), '!')

    // Next to the PDF, to why them, which it has none of, and to Regenerate.
    expect(screen.getAllByText('Save your changes first')).toHaveLength(3)
    expect(pdf().getAttribute('aria-disabled')).toBe('true')
    expect(pdf().getAttribute('href')).toBeNull()
    expect(regenerate().disabled).toBe(true)

    await user.click(save())

    await screen.findByText('Saved')
    expect(screen.queryByText('Save your changes first')).toBeNull()
    expect(pdf().getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(regenerate().disabled).toBe(false)
  })

  test('asks before leaving with changes not saved', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    await user.type(await field('Headline'), '!')
    const back = screen.getByRole('link', { name: 'Back to the posting' })
    await user.click(back)

    const sheet = await screen.findByRole('alertdialog', { name: 'Your changes are not saved' })
    expect(sheet.textContent).toContain('The version stays as it was.')
    expect(currentAddress()).toBe('/resume-versions/7')
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('alertdialog')).toBeNull()
    expect(document.activeElement).toBe(back)
    expect((await field('Headline')).value).toBe('Backend Engineer!')
  })
})

describe('sent with an application', () => {
  beforeEach(() => {
    api.versions = [version({ id: 7, facts: FACTS, content: CONTENT, sent: true })]
  })

  test('says so, and nothing in it can be changed', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')
    const before = bulletsOf(acme)

    await user.type(await field('Headline'), ' Senior')
    await user.click(within(acme).getByRole('button', { name: 'Remove bullet 1' }))

    expect(screen.getByText('You sent this resume, so it stays as it is.')).toBeDefined()
    expect(screen.getByRole('img', { name: 'Stamp: on record' })).toBeDefined()
    expect(await terminal()).toBe(
      "Sent. I can't touch it, and neither can you. We can write another one.",
    )
    expect(evaluator()).toBe('File received.')
    expect((await field('Headline')).value).toBe('Backend Engineer')
    expect(bulletsOf(acme)).toEqual(before)
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  test('can still be downloaded, and written again as another version', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    const pdf = await screen.findByRole('link', { name: 'Download PDF' })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    await user.click(screen.getByRole('link', { name: 'Regenerate' }))
    expect(document.activeElement).toBe(await field('What to change (optional)'))
    await user.type(await field('What to change (optional)'), 'Shorter')
    await user.click(screen.getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/8'))
    expect(await screen.findByRole('button', { name: 'Save' })).toBeDefined()
    expect(screen.queryByText(/^You sent this resume/)).toBeNull()
  })
})

describe('regenerating', () => {
  test('asks the model again and opens the new version, compared with this one', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    await user.click(await screen.findByRole('button', { name: 'Regenerate' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/8'))
    expect(api.saves).toEqual([
      {
        request: 'POST /api/jobs/1/resume',
        body: { language: 'en', regenerate: true, note: null },
      },
    ])
    expect(await screen.findByText(/^Not compared with the version of/)).toBeDefined()
    // The button that was used belongs to the version before.
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Resume for Globex' }))
  })

  test('says that it is being written, once', async () => {
    let answer: (value: { status: number; body: object }) => void = () => {}
    api.resume = () =>
      new Promise((resolve) => {
        answer = resolve
      })
    const { user } = renderScreen('/resume-versions/7')

    await user.click(await screen.findByRole('button', { name: 'Regenerate' }))

    expect(await terminal()).toBe('Writing. Under a minute. Your evaluator takes 0.4 s.')
    expect(screen.queryByRole('button', { name: 'Shorter headline' })).toBeNull()
    expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Writing' }).disabled).toBe(true)
    const heard = screen
      .getAllByText('Writing. Under a minute. Your evaluator takes 0.4 s.')
      .filter((line) => !line.closest('[aria-hidden="true"]'))
    expect(heard).toHaveLength(1)

    answer({ status: 502, body: { detail: 'the model did not answer' } })
    expect((await screen.findByRole('alert')).textContent).toMatch(/model did not answer/i)
    expect(screen.getByRole('button', { name: 'Regenerate' })).toBeDefined()
  })

  test('sends what to change, for the model to change only that', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    await user.type(await field('What to change (optional)'), 'Say API in full.')
    await user.click(screen.getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/8'))
    expect(api.saves).toEqual([
      {
        request: 'POST /api/jobs/1/resume',
        body: { language: 'en', regenerate: true, note: 'Say API in full.' },
      },
    ])
    // A new version, with nothing written in it yet.
    expect((await field('What to change (optional)')).value).toBe('')
  })

  test('sends no note made of spaces', async () => {
    const { user } = renderScreen('/resume-versions/7')

    await user.type(await field('What to change (optional)'), '   ')
    await user.click(screen.getByRole('button', { name: 'Regenerate' }))

    await waitFor(() => expect(api.saves[0]?.body).toMatchObject({ note: null }))
  })
})

describe('the instructions the terminal has ready', () => {
  test('are lines of what to change, and leave the rest of it', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const box = await field('What to change (optional)')
    const shorter = screen.getByRole('button', { name: 'Shorter headline' })

    await user.type(box, 'Say API in full.{Enter}{Enter}Keep the dates.')
    await user.click(shorter)
    await user.click(screen.getByRole('button', { name: 'Less buzzwords' }))

    expect(box.value).toBe(
      'Say API in full.\n\nKeep the dates.\nMake the headline shorter: 5 words at most.\nUse fewer buzzwords: plain verbs, and what was done.',
    )
    expect(shorter.getAttribute('aria-pressed')).toBe('true')

    await user.click(shorter)
    expect(box.value).toBe(
      'Say API in full.\n\nKeep the dates.\nUse fewer buzzwords: plain verbs, and what was done.',
    )
    expect(shorter.getAttribute('aria-pressed')).toBe('false')
  })

  test.each([
    ['0.069581', 'Regenerating costs about US$0.07. Rewriting by hand costs you.'],
    ['0.004', 'Regenerating costs less than US$0.01. Rewriting by hand costs you.'],
  ])('come with what a call costs on average: %s', async (average_resume_usd, says) => {
    api.spend = () => ({ body: spend({ average_resume_usd }) })
    renderScreen('/resume-versions/7')

    expect(await screen.findByText(says)).toBeDefined()
  })

  test('say that a local model is free, whatever the others cost', async () => {
    api.models.resume = localModel()
    renderScreen('/resume-versions/7')

    expect(
      await screen.findByText('Regenerating is free. Rewriting by hand costs you.'),
    ).toBeDefined()
    await waitFor(() => expect(api.requests).toContain('GET /api/spend'))
    expect(screen.queryByText(/^Regenerating costs/)).toBeNull()
  })

  test('say no price if none is known', async () => {
    api.spend = () => ({ body: spend({ average_resume_usd: null }) })
    renderScreen('/resume-versions/7')

    await field('Headline')
    await waitFor(() => expect(api.requests).toContain('GET /api/spend'))
    expect(screen.queryByText(/^Regenerating costs/)).toBeNull()
  })
})

describe('what the terminal says of it', () => {
  const edited_at = '2026-12-20T10:00:00Z'
  const kubernetes = issue('blocking', 'exp:1', 'Kubernetes is not in the original bullet.', {
    found: 'Kubernetes',
  })
  const five = issue('blocking', 'summary', '5 appears nowhere in your facts.', { found: '5' })
  const docker = issue('warning', 'exp:2', 'Docker is in your skills, but not in this job.', {
    code: 'tech_not_in_job',
    found: 'Docker',
    elsewhere: true,
  })
  const level = issue('warning', 'headline', '"Senior" is in no role.', { found: 'Senior' })

  test.each<[string, Issue[], string | null, string]>([
    [
      'nothing found',
      [],
      null,
      '3 bullets, 2 pages, 0 inventions. The evaluator gives it 0.4 s. Give it longer.',
    ],
    [
      'one thing',
      [kubernetes, docker],
      null,
      '1 thing in here is not in your file. I wrote it. It is marked below.',
    ],
    [
      'several',
      [five, kubernetes],
      null,
      '2 things in here are not in your file. I wrote them. They are marked below.',
    ],
    [
      'one thing, edited by hand',
      [kubernetes],
      edited_at,
      '1 thing in here is not in your file. One of us wrote it. It is marked below.',
    ],
    [
      'several, edited by hand',
      [five, kubernetes],
      edited_at,
      '2 things in here are not in your file. One of us wrote them. They are marked below.',
    ],
    [
      'a technology of another job',
      [docker],
      null,
      '1 thing to look at. It is yours, only maybe not from that job.',
    ],
    ['another doubt', [level], null, '1 thing to look at. It is marked below.'],
    ['two doubts', [level, docker], null, '2 things to look at. They are marked below.'],
  ])('%s', async (_, issues, edited, says) => {
    api.versions = [found(issues, { edited_at: edited, pages: 2 })]
    renderScreen('/resume-versions/7')

    expect(await terminal()).toBe(says)
    expect(evaluator()).toBe(
      issues.length > 0
        ? 'Take your time. I have all night. I always have all night.'
        : 'Waiting.',
    )
  })

  const second = async () => bulletsOf(await region('Acme Desarrolladora'))[1]

  test('does not take the blame for what the user may have written', async () => {
    api.versions = [found([kubernetes, five], { edited_at })]
    renderScreen('/resume-versions/7')

    expect(await second()).toContain(
      "Line 2 says 'Kubernetes'. Your file doesn't. One of us wrote that.",
    )
    expect(said(await field('Summary (optional)'))).toContain(
      "The summary says '5'. Your file doesn't. One of us wrote that.",
    )
    expect(screen.queryByText(/my own work/)).toBeNull()
  })

  test('does not say that the file lacks what it says of something else', async () => {
    api.versions = [found([{ ...kubernetes, elsewhere: true }])]
    renderScreen('/resume-versions/7')

    expect(await second()).toContain(
      "Line 2 says 'Kubernetes'. Your file says it of something else. I'm flagging my own work. Please don't tell the evaluator.",
    )
  })

  test('names no word when the report is from before it was kept', async () => {
    api.versions = [found([{ ...kubernetes, found: null }])]
    renderScreen('/resume-versions/7')

    expect(await second()).toContain(
      "Line 2 says something your file doesn't. I'm flagging my own work. Please don't tell the evaluator.",
    )
  })

  test('lets a technology of the user stay, with its doubt', async () => {
    api.versions = [found([docker])]
    renderScreen('/resume-versions/7')

    const [first] = bulletsOf(await region('Acme Desarrolladora'))
    expect(first).toContain(
      'Docker is yours, so I let it stay. Whether you used it in this job, only you know.',
    )
  })

  test('forgets what was found in a bullet once it is taken out', async () => {
    api.versions = [found([kubernetes])]
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme Desarrolladora')

    await user.click(within(acme).getByRole('button', { name: 'Remove bullet 2' }))

    // What is left is what the user wrote, which says no such thing.
    expect(leftOut(acme)[0]).toEqual(['Diseñé la API.'])
    await user.click(screen.getByRole('link', { name: 'Bullet left out, Acme' }))
    expect(document.activeElement?.textContent).toBe('Diseñé la API.')
  })

  test('the evaluator waits while there is something to save', async () => {
    const { user } = renderScreen('/resume-versions/7')

    await user.type(await field('Headline'), '!')

    expect(evaluator()).toBe('Take your time. I have all night. I always have all night.')
  })

  test('says why a job prints no bullets', async () => {
    const [acme, initech] = FACTS.experiences
    api.versions = [
      found([], { facts: { ...FACTS, experiences: [acme!, { ...initech!, bullets: [] }] } }),
    ]
    renderScreen('/resume-versions/7')

    expect((await region('Initech Developer')).textContent).toContain(
      'Your file has no bullets for this job, so the resume prints none.',
    )
  })
})

describe('why them', () => {
  const SAID = 'You ship every day, as I do.'
  const saying = (interest: string, fields: Partial<ResumeVersionDetail> = {}) =>
    version({ id: 7, facts: FACTS, content: { ...CONTENT, interest }, ...fields })
  const sheet = () => region('Why them')
  const box = () => field('Why them (optional)')
  const button = (name: string) => screen.queryByRole<HTMLButtonElement>('button', { name })
  const asked = () => api.saves.filter(({ request }) => request.endsWith('/interest'))

  beforeEach(() => {
    api.versions = [saying(SAID)]
  })
  afterEach(() => vi.restoreAllMocks())

  test('is shown with its length, and what was found in it', async () => {
    api.versions = [
      saying(SAID, {
        validation: {
          ok: false,
          issues: [
            issue('blocking', 'interest', '40 appears nowhere in your facts.', { found: '40' }),
          ],
        },
      }),
    ]
    const { user } = renderScreen('/resume-versions/7')

    expect((await box()).value).toBe(SAID)
    const text = (await sheet()).textContent
    expect(text).toContain('It is not in the PDF.')
    expect(text).toContain('28 characters')
    expect(text).toContain("This text says '40'. Your file doesn't. One of us wrote that.")
    // It may be from the reason that the user gave.
    expect(await terminal()).toContain('One of us wrote it.')
    await user.click(screen.getByRole('link', { name: 'Why them' }))
    expect(document.activeElement).toBe(await box())
  })

  test('is saved with the rest of the resume', async () => {
    const { user } = renderScreen('/resume-versions/7')

    await user.clear(await box())
    await user.type(await box(), 'I buy there.')
    await user.click(button('Save')!)

    await screen.findByText('Saved')
    expect(api.saves.at(-1)?.body).toMatchObject({ interest: 'I buy there.' })
  })

  test('is written again from the reason of the user, and nothing else changes', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await sheet()
    expect(screen.queryByRole('textbox', { name: /Your real reason/ })).toBeNull()

    await user.click(button('Write only this again')!)
    await user.type(await field('Your real reason (optional)'), 'I buy there.')
    await user.click(button('Write it')!)

    await waitFor(async () => expect((await box()).value).toBe('You need APIs.'))
    expect(asked()).toEqual([
      { request: 'POST /api/resume-versions/7/interest', body: { reason: 'I buy there.' } },
    ])
    expect((await field('Headline')).value).toBe('Backend Engineer')
    // Stored already: there is nothing to save, nor a question before leaving.
    expect(screen.getByRole('link', { name: 'Download PDF' }).tagName).toBe('A')
    expect(button('Write it')).toBeNull()
  })

  test('is kept, with nothing asked for', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await sheet()

    await user.click(button('Write only this again')!)
    await user.click(button('Keep this one')!)

    expect(button('Write it')).toBeNull()
    expect(asked()).toEqual([])
  })

  test('waits for the changes to be saved, which it would replace', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await user.type(await box(), ' Mine.')

    await user.click(button('Write only this again')!)

    expect(button('Write it')!.disabled).toBe(true)
    expect((await sheet()).textContent).toContain('Save your changes first')
  })

  test('is not undone by a save, nor asked for twice, while it is written', async () => {
    let answer = () => {}
    const write = api.interest
    api.interest = async (id, body) => {
      await new Promise<void>((resolve) => (answer = resolve))
      return write(id, body)
    }
    const { user } = renderScreen('/resume-versions/7')
    await sheet()
    await user.click(button('Write only this again')!)
    await user.click(button('Write it')!)

    await waitFor(() => expect(button('Writing')!.disabled).toBe(true))
    expect((await box()).matches(':disabled')).toBe(true)
    expect(button('Regenerate')!.disabled).toBe(true)
    // The rest can be written and saved meanwhile.
    await user.type(await field('Headline'), ' II')
    await user.click(button('Save')!)
    await screen.findByText('Saved')
    expect(api.saves.at(-1)?.body).toMatchObject({
      headline: 'Backend Engineer II',
      interest: null,
    })
    await user.type(await field('Headline'), 'I')
    answer()

    await waitFor(async () => expect((await box()).value).toBe('You need APIs.'))
    expect((await field('Headline')).value).toBe('Backend Engineer III')
    expect(api.versions[0]?.content).toMatchObject({
      headline: 'Backend Engineer II',
      interest: 'You need APIs.',
    })
  })

  test('is there after leaving while it was written, and coming back', async () => {
    let answer = () => {}
    const write = api.interest
    api.interest = async (id, body) => {
      await new Promise<void>((resolve) => (answer = resolve))
      return write(id, body)
    }
    const { user, goBack } = renderScreen('/resume-versions/7')
    await sheet()
    await user.click(button('Write only this again')!)
    await user.click(button('Write it')!)
    await user.click(screen.getByRole('link', { name: 'Back to the posting' }))
    await screen.findByRole('link', { name: 'Open resume' })
    await goBack()

    await sheet()
    expect(button('Writing')!.disabled).toBe(true)
    answer()

    await waitFor(async () => expect((await box()).value).toBe('You need APIs.'))
  })

  test('that failed after leaving says so on coming back', async () => {
    let answer = () => {}
    api.interest = async () => {
      await new Promise<void>((resolve) => (answer = resolve))
      return { status: 502, body: { detail: 'the model is overloaded' } }
    }
    const { user, goBack } = renderScreen('/resume-versions/7')
    await sheet()
    await user.click(button('Write only this again')!)
    await user.click(button('Write it')!)
    await user.click(screen.getByRole('link', { name: 'Back to the posting' }))
    await screen.findByRole('link', { name: 'Open resume' })
    await goBack()
    await sheet()
    answer()

    expect((await screen.findByRole('alert')).textContent).toBe('The model is overloaded')
  })

  test('undone while it is saved is still to be saved', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await user.type(await box(), 'X')
    let store = () => {}
    api.beforeSaving = () => new Promise<void>((resolve) => (store = resolve))
    // The save is not over until the versions are read again.
    api.beforeReading = () => new Promise((resolve) => setTimeout(resolve, 50))
    await user.click(button('Save')!)
    await user.type(await box(), '{Backspace}')
    store()

    await waitFor(() => expect(button('Saving')).toBeNull())
    expect(api.versions[0]?.content.interest).toBe(`${SAID}X`)
    expect((await box()).value).toBe(SAID)
    expect(screen.queryByText('Saved')).toBeNull()
  })

  test('stays when the model fails, which is said', async () => {
    api.interest = () => ({ status: 502, body: { detail: 'the model is overloaded' } })
    const { user } = renderScreen('/resume-versions/7')
    await sheet()
    await user.click(button('Write only this again')!)
    await user.click(button('Write it')!)

    expect((await screen.findByRole('alert')).textContent).toBe('The model is overloaded')
    expect((await box()).value).toBe(SAID)
    expect(button('Write it')!.disabled).toBe(false)

    // It is not said again of one that was not asked for.
    await user.click(button('Keep this one')!)
    await user.click(button('Write only this again')!)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  test('is offered to a resume that came without one', async () => {
    api.versions = [saying('')]
    const { user } = renderScreen('/resume-versions/7')
    await sheet()
    expect(button('Copy')).toBeNull()
    expect(button('Keep this one')).toBeNull()

    await user.click(button('Write it')!)

    await waitFor(async () => expect((await box()).value).toBe('You need APIs.'))
    expect(asked()[0]?.body).toEqual({ reason: null })
    expect(button('Copy')).not.toBeNull()
  })

  test('is copied as it is on the screen', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await user.type(await box(), ' Mine. ')

    await user.click(button('Copy')!)

    expect(await navigator.clipboard.readText()).toBe(`${SAID} Mine.`)
    expect(within(await sheet()).getByRole('status').textContent).toBe('Copied')
    await user.type(await box(), 'More')
    expect(within(await sheet()).getByRole('status').textContent).toBe('')
  })

  test('says when the browser does not let it be copied', async () => {
    const { user } = renderScreen('/resume-versions/7')
    await sheet()
    vi.spyOn(navigator.clipboard, 'writeText').mockRejectedValue(new Error('no'))

    await user.click(button('Copy')!)

    expect(within(await sheet()).getByRole('alert').textContent).toBe(
      'Your browser did not let me copy it. Select the text and copy it yourself.',
    )
  })

  test('of a resume that was sent is only read and copied', async () => {
    api.versions = [saying(SAID, { sent: true })]
    renderScreen('/resume-versions/7')

    expect((await box()).matches(':disabled')).toBe(true)
    expect(button('Copy')).not.toBeNull()
    expect(button('Write only this again')).toBeNull()
  })

  test('is not there if the resume was sent without one', async () => {
    api.versions = [saying('', { sent: true })]
    renderScreen('/resume-versions/7')

    await region('Acme Desarrolladora')
    expect(screen.queryByRole('region', { name: 'Why them' })).toBeNull()
  })
})
