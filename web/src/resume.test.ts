import { describe, expect, test } from 'vitest'

import type { Content, Issue } from './api/client'
import { changes, compared, issuesAt, place, previousOf } from './resume'
import { job, project, version } from './test/fakeApi'

const content = (fields: Partial<Content> = {}): Content => ({
  headline: 'Backend Developer',
  summary: '',
  experiences: [{ id: 1, bullets: [{ source_id: 'exp:1', text: 'Designed the API.' }] }],
  projects: [{ id: 1, bullets: [] }],
  skills_highlighted: [],
  translations: [{ original: 'Desarrolladora', translation: 'Developer' }],
  interest: '',
  ...fields,
})

describe('changes', () => {
  test('finds nothing between two equal versions', () => {
    expect(changes(content(), content())).toEqual({
      before: new Map(),
      added: new Set(),
      dropped: new Set(),
      droppedEntries: [],
    })
  })

  test('keeps the text before of what changed, by field', () => {
    const now = content({
      headline: 'Backend Engineer',
      experiences: [{ id: 1, bullets: [{ source_id: 'exp:1', text: 'Built the API.' }] }],
      translations: [{ original: 'Desarrolladora', translation: 'Engineer' }],
    })

    expect(changes(content(), now).before).toEqual(
      new Map([
        ['headline', 'Backend Developer'],
        ['exp:1', 'Designed the API.'],
        ['translation:Desarrolladora', 'Developer'],
      ]),
    )
  })

  test('tells the bullets, jobs and projects that came and went', () => {
    const now = content({
      experiences: [{ id: 2, bullets: [{ source_id: 'exp:2', text: 'Migrated it.' }] }],
      projects: [{ id: 2, bullets: [{ source_id: 'proj:3', text: 'Wrote it.' }] }],
    })

    const found = changes(content(), now)

    expect(found.added).toEqual(new Set(['exp:2', 'proj:3', 'experience:2', 'project:2']))
    expect(found.dropped).toEqual(new Set(['exp:1']))
    expect(found.droppedEntries).toEqual(['experience:1', 'project:1'])
  })
})

describe('two versions compared', () => {
  /** A version with a bullet added to its only job. */
  const added = (wrote: string, says = wrote) => {
    const { facts } = version()
    const [acme] = facts.experiences
    const fact = { id: 9, text: wrote, added: true }
    return version({
      facts: { ...facts, experiences: [{ ...acme!, bullets: [...acme!.bullets, fact] }] },
      content: content({
        experiences: [{ id: 1, bullets: [{ source_id: 'exp:9', text: says }] }],
      }),
    })
  }

  test('are not if the facts of the user changed', () => {
    const { facts } = version()
    expect(compared(version(), version({ facts: { ...facts, experiences: [] } }))).toBeNull()
  })

  test('tell what a model made of a bullet that the user added', () => {
    const found = compared(added('Trained 4.'), added('Trained 4.', 'Coached 4.'))

    expect(found?.before).toEqual(new Map([['exp:9', 'Trained 4.']]))
    expect(found?.added).toEqual(new Set())
  })

  test('tell what the user made since of a bullet they added', () => {
    const found = compared(added('Trained 4.'), added('Trained 4 developers.'))

    expect(found?.before).toEqual(new Map([['exp:9', 'Trained 4.']]))
    expect(found?.added).toEqual(new Set())
  })
})

test('the version before is the newest older one in the same language', () => {
  const newest = version({ id: 9, language: 'en' })
  const spanish = version({ id: 8, language: 'es' })
  // As the API lists them: the newest first.
  const versions = [
    newest,
    spanish,
    version({ id: 7, language: 'en' }),
    version({ id: 6, language: 'en' }),
  ]

  expect(previousOf(versions, newest)?.id).toBe(7)
  expect(previousOf(versions, spanish)).toBeUndefined()
})

test('an issue with no place on the screen has none', () => {
  const issue = (field: string): Issue => ({
    severity: 'warning',
    code: 'code',
    field,
    message: field,
    elsewhere: false,
  })
  const issues = [issue('headline'), issue('exp:1'), issue('skill:9'), issue('exp:1')]

  const at = issuesAt(issues, new Set(['headline', 'exp:1']))

  expect([...at]).toEqual([
    ['headline', [issue('headline')]],
    ['exp:1', [issue('exp:1'), issue('exp:1')]],
  ])
})

test.each([
  ['headline', 'Headline'],
  ['summary', 'Summary'],
  ['interest', 'Why them'],
  ['exp:2', 'Bullet 1, Acme'],
  ['exp:1', 'Bullet left out, Acme'],
  ['proj:5', 'Bullet left out, Shop'],
  ['exp:99', 'Bullet with id 99'],
  ['experience:1', 'Acme'],
  ['experience:9', 'Job 9'],
  ['project:3', 'Shop'],
  ['project:9', 'Project 9'],
  ['skill:7', 'Skill 7'],
  ['translation:Note: all', 'Translation of "Note: all"'],
])('%s is called %s', (field, name) => {
  const facts = {
    ...version().facts,
    experiences: [
      job(1, {
        company: 'Acme',
        bullets: [
          { id: 1, text: 'One', added: false },
          { id: 2, text: 'Two', added: false },
        ],
      }),
    ],
    projects: [project(3, { name: 'Shop', bullets: [{ id: 5, text: 'Five', added: false }] })],
  }
  // The project was not chosen.
  const chosen = { experiences: [{ id: 1, bullets: [{ source_id: 'exp:2' }] }], projects: [] }

  expect(place(field, facts, chosen)).toBe(name)
})
