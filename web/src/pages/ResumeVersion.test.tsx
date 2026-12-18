import { screen, waitFor, within } from '@testing-library/react'
import { beforeEach, describe, expect, test } from 'vitest'

import type { Content, Facts, Issue } from '../api/client'
import { aboutUser, FakeApi, job, posting, project, version } from '../test/fakeApi'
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
const texts = (list: HTMLElement) =>
  within(list)
    .getAllByRole('listitem')
    .map((item) => item.textContent)

describe('a resume adapted to a posting', () => {
  test('shows each bullet under its original, and what was left out', async () => {
    renderScreen('/resume-versions/7')

    const acme = await region('Acme · Desarrolladora')
    expect(texts(within(acme).getByRole('list', { name: 'In the resume' }))).toEqual([
      'Original: Migré la base.Migrated the database.',
      'Original: Diseñé la API.Designed the API.',
    ])
    expect(texts(within(acme).getByRole('list', { name: 'Left out' }))).toEqual(['Probé todo.'])
    const initech = await region('Initech · Developer')
    expect(within(initech).queryByRole('list', { name: 'In the resume' })).toBeNull()
    expect(texts(within(initech).getByRole('list', { name: 'Left out' }))).toEqual([
      'Atendí soporte.',
    ])
    // Only the chosen projects are printed.
    expect(await region('Blog')).toBeDefined()
    expect(screen.queryByRole('region', { name: 'Tienda' })).toBeNull()
  })

  test('shows the headline, the summary and the translations next to the originals', async () => {
    renderScreen('/resume-versions/7')

    const headline = await region('Headline')
    expect(headline.textContent).toContain('Original: Desarrolladora')
    expect(headline.textContent).toContain('Backend Engineer')
    expect((await region('Summary')).textContent).toContain('Original: Construyo APIs.')
    const translations = await region('Translations')
    expect(within(translations).getByRole('definition').textContent).toBe('Developer')
    expect(within(translations).getByRole('term').textContent).toBe('Desarrolladora')
  })

  test('shows each issue next to what it is about, and the others above', async () => {
    const issue = (severity: Issue['severity'], field: string, message: string): Issue => ({
      severity,
      code: 'code',
      field,
      message,
    })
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

    expect((await region('Headline')).textContent).toContain(
      'Worth a look: "Senior" is in no role nor in your headline.',
    )
    const acme = await region('Acme · Desarrolladora')
    expect(texts(within(acme).getByRole('list', { name: 'In the resume' }))[1]).toContain(
      'It says what your facts do not: 40 is not in the original bullet.',
    )
    expect(texts(within(acme).getByRole('list', { name: 'Left out' }))[0]).toContain(
      'Worth a look: This bullet belongs to another job; it is not printed.',
    )
    expect((await region('Translations')).textContent).toContain(
      'It says what your facts do not: Kotlin is not in "Desarrolladora".',
    )
    expect(texts(screen.getByRole('list', { name: 'Worth a look' }))).toEqual([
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
    expect((await region('Headline')).textContent).toContain('Before: Backend Developer')
    const acme = await region('Acme · Desarrolladora')
    expect(texts(within(acme).getByRole('list', { name: 'In the resume' }))).toEqual([
      'Original: Migré la base.Migrated the database.New since the previous version',
      'Original: Diseñé la API.Designed the API.',
    ])
    expect(texts(within(acme).getByRole('list', { name: 'Left out' }))).toEqual([
      'Probé todo.In the previous version',
    ])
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

describe('regenerating', () => {
  test('asks the model again and opens the new version, compared with this one', async () => {
    const { user, currentAddress } = renderScreen('/resume-versions/7')

    await user.click(await screen.findByRole('button', { name: 'Regenerate' }))

    await waitFor(() => expect(currentAddress()).toBe('/resume-versions/8'))
    expect(api.saves).toEqual([
      { request: 'POST /api/jobs/1/resume', body: { language: 'en', regenerate: true } },
    ])
    expect(await screen.findByText(/^Not compared with the version of/)).toBeDefined()
  })
})
