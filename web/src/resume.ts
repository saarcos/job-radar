import type { Content, Facts, Issue, ResumeVersion } from './api/client'

/** What the screen says of each field of a resume besides its text. */
export type Review = {
  /** What the validator found, by field. */
  issues: Map<string, Issue[]>
  /** Since the version before; null if there is none to compare with. */
  changes: Changes | null
}

/** How a resume names the bullets of a job or of a project: 'exp:12', 'proj:3'. */
export type Kind = 'exp' | 'proj'

export const sourceId = (kind: Kind, id: number) => `${kind}:${id}`

/**
 * The version before this one in the same language, if there is one.
 *
 * @param versions As the API lists them: the newest first.
 */
export const previousOf = (versions: ResumeVersion[], version: ResumeVersion) =>
  versions.find((one) => one.language === version.language && one.id < version.id)

/** What changed from one version of a resume to the next, by field. */
export type Changes = {
  /** The text before of what was rewritten: a bullet, 'headline', 'summary' or 'translation:' and its original. */
  before: Map<string, string>
  /** Bullets ('exp:12') and projects ('project:2') that were not in it. */
  added: Set<string>
  /** Bullets that were in it and are not. */
  dropped: Set<string>
  /** Ids of the projects that were in it and are not. */
  droppedProjects: number[]
}

/**
 * Whether two versions were made from the same facts. If not, their bullets
 * cannot be compared: saving a job gives its bullets new ids.
 */
export const sameFacts = (one: Facts, other: Facts) => JSON.stringify(one) === JSON.stringify(other)

export function changes(previous: Content, current: Content): Changes {
  const was = texts(previous)
  const is = texts(current)
  const before = new Map(
    [...is].flatMap(([field, text]) => {
      const old = was.get(field)
      return old !== undefined && old !== text ? [[field, old] as const] : []
    }),
  )
  const projects = (content: Content) => content.projects.map(({ id }) => id)
  const bullets = (content: Content) =>
    [...content.experiences, ...content.projects].flatMap((entry) =>
      entry.bullets.map(({ source_id }) => source_id),
    )
  const bulletsBefore = new Set(bullets(previous))
  const projectsBefore = new Set(projects(previous))
  const projectsNow = new Set(projects(current))
  return {
    before,
    added: new Set([
      ...bullets(current).filter((field) => !bulletsBefore.has(field)),
      ...projects(current)
        .filter((id) => !projectsBefore.has(id))
        .map((id) => `project:${id}`),
    ]),
    dropped: new Set(bullets(previous).filter((field) => !is.has(field))),
    droppedProjects: projects(previous).filter((id) => !projectsNow.has(id)),
  }
}

/** Every text of a resume that can be rewritten, by the field the validator names it with. */
function texts(content: Content): Map<string, string> {
  return new Map([
    ['headline', content.headline],
    ['summary', content.summary],
    ...[...content.experiences, ...content.projects].flatMap((entry) =>
      entry.bullets.map(({ source_id, text }) => [source_id, text] as const),
    ),
    ...content.translations.map(
      ({ original, translation }) => [`translation:${original}`, translation] as const,
    ),
  ])
}

/**
 * The fields the screen shows a resume with: its headline and summary, every
 * bullet of its jobs and chosen projects, in it or left out, and its
 * translations.
 */
export function fieldsShown(facts: Facts, content: Content): Set<string> {
  const chosen = new Set(content.projects.map(({ id }) => id))
  return new Set([
    'headline',
    'summary',
    ...facts.experiences.flatMap((job) => job.bullets.map(({ id }) => sourceId('exp', id))),
    ...facts.projects
      .filter(({ id }) => chosen.has(id))
      .flatMap((project) => project.bullets.map(({ id }) => sourceId('proj', id))),
    ...content.translations.map(({ original }) => `translation:${original}`),
  ])
}

/** The issues by the field they are about, and apart those of fields not shown. */
export function placeIssues(
  issues: Issue[],
  shown: Set<string>,
): { at: Map<string, Issue[]>; elsewhere: Issue[] } {
  const at = new Map<string, Issue[]>()
  const elsewhere: Issue[] = []
  for (const issue of issues) {
    if (shown.has(issue.field)) at.set(issue.field, [...(at.get(issue.field) ?? []), issue])
    else elsewhere.push(issue)
  }
  return { at, elsewhere }
}

/** Where an issue is, in words: its field is 'headline', 'exp:12', 'skill:7'... */
export function place(field: string): string {
  const [kind, ...rest] = field.split(':')
  const what = rest.join(':')
  switch (kind) {
    case 'headline':
      return 'Headline'
    case 'summary':
      return 'Summary'
    case 'exp':
    case 'proj':
      return `Bullet ${field}`
    case 'experience':
      return `Job ${what}`
    case 'project':
      return `Project ${what}`
    case 'skill':
      return `Skill ${what}`
    case 'translation':
      return `Translation of "${what}"`
    default:
      return field
  }
}
