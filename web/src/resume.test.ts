import { describe, expect, test } from 'vitest'

import type { Content, Issue } from './api/client'
import { changes, placeIssues, previousOf } from './resume'
import { version } from './test/fakeApi'

const content = (fields: Partial<Content> = {}): Content => ({
  headline: 'Backend Developer',
  summary: '',
  experiences: [{ id: 1, bullets: [{ source_id: 'exp:1', text: 'Designed the API.' }] }],
  projects: [{ id: 1, bullets: [] }],
  skills_highlighted: [],
  translations: [{ original: 'Desarrolladora', translation: 'Developer' }],
  ...fields,
})

describe('changes', () => {
  test('finds nothing between two equal versions', () => {
    expect(changes(content(), content())).toEqual({
      before: new Map(),
      added: new Set(),
      dropped: new Set(),
      droppedProjects: [],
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

  test('tells the bullets and projects that came and went', () => {
    const now = content({
      experiences: [{ id: 1, bullets: [{ source_id: 'exp:2', text: 'Migrated it.' }] }],
      projects: [{ id: 2, bullets: [{ source_id: 'proj:3', text: 'Wrote it.' }] }],
    })

    const found = changes(content(), now)

    expect(found.added).toEqual(new Set(['exp:2', 'project:2', 'proj:3']))
    expect(found.dropped).toEqual(new Set(['exp:1']))
    expect(found.droppedProjects).toEqual([1])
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

test('an issue with no place on the screen goes apart', () => {
  const issue = (field: string): Issue => ({
    severity: 'warning',
    code: 'code',
    field,
    message: field,
  })
  const issues = [issue('headline'), issue('exp:1'), issue('skill:9'), issue('exp:1')]

  const { at, elsewhere } = placeIssues(issues, new Set(['headline', 'exp:1']))

  expect(at.get('exp:1')).toEqual([issue('exp:1'), issue('exp:1')])
  expect(at.get('headline')).toEqual([issue('headline')])
  expect(elsewhere).toEqual([issue('skill:9')])
})
