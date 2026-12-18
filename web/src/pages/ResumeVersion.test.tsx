import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import type { Content, Facts, Issue } from '../api/client'
import { aboutUser, FakeApi, job, posting, project, refusal, version } from '../test/fakeApi'
import { renderScreen } from '../test/renderScreen'

let api: FakeApi

const bullet = (id: number, text: string) => ({ id, text })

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
}

const issue = (severity: Issue['severity'], field: string, message: string): Issue => ({
  severity,
  code: 'code',
  field,
  message,
})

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
  return within(item).getByRole('button', { name: 'Add' })
}

describe('a resume adapted to a posting', () => {
  test('shows each bullet over its original, and what was left out', async () => {
    renderScreen('/resume-versions/7')

    const acme = await region('Acme · Desarrolladora')
    expect(bulletsOf(acme)).toEqual([
      ['Migrated the database.', 'Original: Migré la base.'],
      ['Designed the API.', 'Original: Diseñé la API.'],
    ])
    expect(leftOut(acme)).toEqual([['Probé todo.']])
    const initech = await region('Initech · Developer')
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

  test('shows each issue next to what it is about, and the others above', async () => {
    api.versions = [
      version({
        id: 7,
        facts: FACTS,
        content: CONTENT,
        validation: {
          ok: false,
          issues: [
            issue('warning', 'headline', '"Senior" is in no role nor in your headline.'),
            issue('blocking', 'exp:1', '40 is not in the original bullet.'),
            issue('warning', 'exp:3', 'This bullet belongs to another job; it is not printed.'),
            issue('blocking', 'translation:Desarrolladora', 'Kotlin is not in "Desarrolladora".'),
            issue('warning', 'skill:9', 'No skill of your facts has id 9; it is ignored.'),
          ],
        },
      }),
    ]
    renderScreen('/resume-versions/7')

    expect(said(await field('Headline'))).toContain(
      'Worth a look: "Senior" is in no role nor in your headline.',
    )
    const acme = await region('Acme · Desarrolladora')
    expect(bulletsOf(acme)[1]).toContain(
      'It says what your facts do not: 40 is not in the original bullet.',
    )
    expect(leftOut(acme)[0]).toContain(
      'Worth a look: This bullet belongs to another job; it is not printed.',
    )
    expect(said(await field('Desarrolladora'))).toContain(
      'It says what your facts do not: Kotlin is not in "Desarrolladora".',
    )
    const others = within(screen.getByRole('list', { name: 'Worth a look' }))
    expect(others.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'Skill 9: No skill of your facts has id 9; it is ignored.',
    ])
    expect(screen.queryByRole('list', { name: 'It says what your facts do not' })).toBeNull()
    expect(screen.getByText(/Nothing else is checked/)).toBeDefined()
  })

  test('says when the validator found nothing', async () => {
    renderScreen('/resume-versions/7')

    expect(await screen.findByText(/every number and named technology is in your facts/)).toBeDefined()
  })

  test('says when it was written before resumes were checked', async () => {
    api.versions = [version({ id: 7, validation: null })]
    renderScreen('/resume-versions/7')

    expect(await screen.findByText(/Not checked: it was written before/)).toBeDefined()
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
    const acme = await region('Acme · Desarrolladora')
    expect(bulletsOf(acme)).toEqual([
      ['Migrated the database.', 'Original: Migré la base.', 'New since the previous version'],
      ['Designed the API.', 'Original: Diseñé la API.'],
    ])
    expect(leftOut(acme)).toEqual([['Probé todo.', 'In the previous version']])
    expect((await region('Blog')).textContent).toContain('New since the previous version')
    expect(screen.getByText('No longer in it: Tienda.')).toBeDefined()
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
    const acme = await region('Acme · Desarrolladora')
    await rewrite(within(acme).getByRole('textbox', { name: 'Bullet 2' }), 'Designed the public API.')
    await rewrite(await field('Desarrolladora'), 'Engineer')
    await user.click(save())

    expect((await screen.findByRole('status')).textContent).toBe('Saved')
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
        },
      },
    ])
  })

  test('moves and removes bullets, and adds back those left out as the user wrote them', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme · Desarrolladora')
    const initech = await region('Initech · Developer')

    await user.click(within(acme).getByRole('button', { name: 'Move bullet 2 up' }))
    await user.click(within(acme).getByRole('button', { name: 'Remove bullet 2' }))
    // Back with the others left out, in the order of the facts.
    expect(leftOut(acme)).toEqual([['Migré la base.'], ['Probé todo.']])
    await user.click(add(acme, 'Probé todo.'))
    await user.click(add(initech, 'Atendí soporte.'))

    expect(bulletsOf(acme).map(([text]) => text)).toEqual(['Designed the API.', 'Probé todo.'])
    expect(leftOut(acme)).toEqual([['Migré la base.']])
    expect(within(initech).queryByRole('list', { name: 'Left out' })).toBeNull()
    // There is nothing to write a new one from.
    expect(screen.queryByRole('button', { name: /^Add a/ })).toBeNull()
    await user.click(save())
    await screen.findByRole('status')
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
        'It says what your facts do not: "Backend Engineer with Kotlin" names Kotlin.',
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
    const acme = await region('Acme · Desarrolladora')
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

    expect(screen.getByText('Save your changes first')).toBeDefined()
    expect(pdf().getAttribute('aria-disabled')).toBe('true')
    expect(pdf().getAttribute('href')).toBeNull()
    expect(regenerate().disabled).toBe(true)

    await user.click(save())

    await screen.findByRole('status')
    expect(screen.queryByText('Save your changes first')).toBeNull()
    expect(pdf().getAttribute('href')).toBe('/api/resume-versions/7.pdf')
    expect(regenerate().disabled).toBe(false)
  })

  test('asks before leaving with changes not saved', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    await user.type(await field('Headline'), '!')
    await user.click(screen.getByRole('link', { name: 'Back to the posting' }))

    expect((await screen.findByRole('alertdialog')).textContent).toContain(
      'Your changes are not saved',
    )
    expect(currentAddress()).toBe('/resume-versions/7')
  })
})

describe('sent with an application', () => {
  beforeEach(() => {
    api.versions = [version({ id: 7, facts: FACTS, content: CONTENT, sent: true })]
  })

  test('says so, and nothing in it can be changed', async () => {
    const { user } = renderScreen('/resume-versions/7')
    const acme = await region('Acme · Desarrolladora')
    const before = bulletsOf(acme)

    await user.type(await field('Headline'), ' Senior')
    await user.click(within(acme).getByRole('button', { name: 'Remove bullet 1' }))

    expect(
      screen.getByText(
        'You sent this resume, so it stays as it is. Regenerate writes another version.',
      ),
    ).toBeDefined()
    expect((await field('Headline')).value).toBe('Backend Engineer')
    expect(bulletsOf(acme)).toEqual(before)
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull()
  })

  test('can still be downloaded, and written again as another version', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    const pdf = await screen.findByRole('link', { name: 'Download PDF' })
    expect(pdf.getAttribute('href')).toBe('/api/resume-versions/7.pdf')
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
