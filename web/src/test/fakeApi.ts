import { vi } from 'vitest'

import type {
  Application,
  ApplicationIn,
  ApplicationSummary,
  Certification,
  ContentIn,
  Education,
  Experience,
  Facts,
  FactsDraft,
  FactsIn,
  ImportedFacts,
  JobDetail,
  JobPage,
  JobStatus,
  Model,
  Profile,
  ProfileIn,
  Project,
  Resume,
  ResumeIn,
  ResumeVersion,
  ResumeVersionDetail,
  SearchProfile,
  SearchProfileIn,
  Section,
  SkillIn,
  Source,
  SyncRun,
  SyncSummary,
  Validation,
} from '../api/client'

const HOUR = 3_600_000
export const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()

export function posting(fields: Partial<JobDetail> & { id: number }): JobDetail {
  return {
    company: 'Acme',
    title: `Posting ${fields.id}`,
    url: `https://jobs.example/${fields.id}`,
    region_hint: null,
    salary_raw: null,
    remote_modality: null,
    seniority_hint: null,
    applications_count: null,
    language: 'en',
    posted_at: hoursAgo(1),
    expires_at: null,
    status: 'new',
    first_seen_at: hoursAgo(1),
    last_seen_at: hoursAgo(1),
    description_md: 'We build our API with Python.',
    is_open: true,
    closed_at: null,
    sources: ['getonboard'],
    sightings: [],
    application: null,
    ...fields,
  }
}

/** The application to posting 1, just recorded. */
export function application(fields: Partial<Application> = {}): Application {
  return {
    id: 1,
    job_posting_id: 1,
    resume_version_id: null,
    status: 'applied',
    applied_at: '2026-12-18T15:00:00Z',
    notes: null,
    history: [{ status: 'applied', changed_at: '2026-12-18T15:00:00Z' }],
    ...fields,
  }
}

export function profile(
  id: number,
  name: string,
  is_default = false,
  fields: Partial<SearchProfile> = {},
): SearchProfile {
  return {
    id,
    name,
    include_keywords: [],
    exclude_keywords: [],
    exclude_seniority: [],
    seniority_levels: [],
    languages: null,
    max_age_days: 60,
    source_slugs: null,
    country: null,
    regions: [],
    is_default,
    ...fields,
  }
}

export function run(source: string, fields: Partial<SyncRun> = {}): SyncRun {
  return {
    id: 1,
    source,
    status: 'ok',
    started_at: hoursAgo(2),
    finished_at: hoursAgo(2),
    postings_seen: 10,
    error: null,
    ...fields,
  }
}

/** The user's own profile; profile() above makes a search profile. */
export function aboutUser(fields: Partial<Profile> = {}): Profile {
  return {
    full_name: 'Ada Example',
    headline: 'Backend developer',
    location: 'Lima, Peru',
    email: 'ada@example.com',
    phone: null,
    links: [],
    facts_language: 'en',
    summary: null,
    ...fields,
  }
}

/** The skills as the API stores them, given those of each title. */
export const skills = (groups: Record<string, string[]>) =>
  Object.entries(groups)
    .flatMap(([category, names]) => names.map((name) => ({ category, name })))
    .map((skill, index) => ({ id: index + 1, ...skill }))

const bullets = (texts: string[]) => texts.map((text, index) => ({ id: index + 1, text }))

export function job(id: number, fields: Partial<Experience> = {}, did: string[] = []): Experience {
  return {
    id,
    role: 'Developer',
    company: `Company ${id}`,
    location: null,
    start_date: '2023-01',
    end_date: null,
    stack: [],
    bullets: bullets(did),
    ...fields,
  }
}

export function project(id: number, fields: Partial<Project> = {}, did: string[] = []): Project {
  return {
    id,
    name: `Project ${id}`,
    kind: null,
    repo_url: null,
    live_url: null,
    stack: [],
    bullets: bullets(did),
    ...fields,
  }
}

export function degree(id: number, fields: Partial<Education> = {}): Education {
  return {
    id,
    degree: `Degree ${id}`,
    institution: 'Example University',
    location: null,
    graduation_date: null,
    ...fields,
  }
}

export function certification(id: number, fields: Partial<Certification> = {}): Certification {
  return { id, name: `Certification ${id}`, issuer: 'Acme', issued_date: null, url: null, ...fields }
}

export function resume(fields: Partial<Resume> = {}): Resume {
  return {
    id: 7,
    job_posting_id: 1,
    language: 'en',
    model: 'claude-opus-5-5',
    prompt_version: '1',
    created_at: '2026-12-16T14:32:00Z',
    edited_at: null,
    generated: true,
    validation: { ok: true, issues: [] },
    ...fields,
  }
}

/** A stored resume for posting 1: one job, with one of its two bullets chosen. */
export function version(fields: Partial<ResumeVersionDetail> = {}): ResumeVersionDetail {
  return {
    id: 7,
    job_posting_id: 1,
    language: 'en',
    model: 'claude-opus-5-5',
    prompt_version: '2',
    created_at: '2026-12-16T14:32:00Z',
    edited_at: null,
    sent: false,
    validation: { ok: true, issues: [] },
    facts: {
      profile: aboutUser({ headline: 'Desarrolladora', facts_language: 'es' }),
      experiences: [job(1, { company: 'Acme' }, ['Diseñé la API.', 'Migré la base.'])],
      projects: [],
      education: [],
      skills: [],
      certifications: [],
    },
    content: {
      headline: 'Backend Developer',
      summary: '',
      experiences: [{ id: 1, bullets: [{ source_id: 'exp:1', text: 'Designed the API.' }] }],
      projects: [],
      skills_highlighted: [],
      translations: [],
    },
    pages: 1,
    ...fields,
  }
}

const summaryOf = ({
  id,
  job_posting_id,
  language,
  model,
  prompt_version,
  created_at,
  edited_at,
}: ResumeVersionDetail): ResumeVersion => ({
  id,
  job_posting_id,
  language,
  model,
  prompt_version,
  created_at,
  edited_at,
})

type ImportedJob = ImportedFacts['experiences'][number]
type ImportedProject = ImportedFacts['projects'][number]

/** A job as a model read it, with nothing left to fill in. */
export function importedJob(fields: Partial<ImportedJob> = {}): ImportedJob {
  return {
    role: 'Developer',
    company: 'Acme',
    location: '',
    dates: 'Mar 2021 – Present',
    start_date: '2021-03',
    end_date: '',
    current: fields.start_date === undefined,
    stack: ['Python'],
    bullets: ['Built the billing service.'],
    questions: [],
    ...fields,
  }
}

export function importedProject(fields: Partial<ImportedProject> = {}): ImportedProject {
  return {
    name: 'Radar',
    kind: '',
    repo_url: '',
    live_url: '',
    stack: [],
    bullets: [],
    questions: [],
    ...fields,
  }
}

/** What a model read of a user with one job. */
export function importedFacts(fields: Partial<ImportedFacts> = {}): ImportedFacts {
  return {
    profile: { ...aboutUser(), phone: '', summary: '' },
    experiences: [importedJob()],
    projects: [],
    education: [],
    skills: [{ category: 'Languages', name: 'Python' }],
    certifications: [],
    ...fields,
  }
}

/** The facts of a user who has not written any. */
export const noFacts = (): Facts => ({
  profile: null,
  experiences: [],
  projects: [],
  education: [],
  skills: [],
  certifications: [],
})

/** How the API says that a field is wrong. */
export function refusal(...problems: { loc: (string | number)[]; type: string; msg: string }[]) {
  return { status: 422, body: { detail: problems } }
}

type Answer = { status?: number; body: unknown }

/**
 * The API, in memory, in place of fetch.
 *
 * Built with the types generated from the real one, so a change in the
 * contract breaks the tests when they compile. A test changes its fields to
 * set the scene, and reads `requests` to see what the screen asked for.
 */
export class FakeApi {
  jobs: JobDetail[] = []
  /** The postings each profile shows; a profile not listed shows all. */
  shownBy: Record<number, number[]> = {}
  total: number | null = null
  profiles: SearchProfile[] = [profile(1, 'All postings', true)]
  sources: Source[] = [
    { slug: 'getonboard', name: 'Get on Board' },
    { slug: 'weworkremotely', name: 'We Work Remotely' },
  ]
  runs: SyncRun[] = [run('getonboard'), run('weworkremotely')]
  /** What POST /api/sync does. */
  sync: () => Promise<Answer> | Answer = () => ({ body: this.summary() })
  /** Runs before a PATCH is stored: wait in it to delay one, throw to refuse it. */
  beforeMarking: (id: number, status: JobStatus) => Promise<void> | void = () => {}
  /** By default, the least that can be adapted to a posting. */
  facts: Facts = { ...noFacts(), profile: aboutUser(), experiences: [job(1)] }
  model: Model = { name: 'claude-opus-5-5', key: 'ANTHROPIC_API_KEY', ready: true }
  /** What a model answers when it reads a PDF or what the user typed. */
  draft: () => Promise<Answer> | Answer = () => ({
    body: { facts: importedFacts(), doubts: [] } satisfies FactsDraft,
  })
  /** Runs before a save is stored: wait in it to delay it, return an answer to refuse it. */
  beforeSaving: () => Promise<Answer | void> | Answer | void = () => {}
  /** What was sent to be stored, in order. */
  saves: { request: string; body?: unknown }[] = []
  requests: string[] = []
  /** The resumes generated, in any order: the API lists them newest first. */
  versions: ResumeVersionDetail[] = []
  /** What the API finds in a resume edited by hand: by default, nothing. */
  checks: (content: ContentIn) => Validation = () => ({ ok: true, issues: [] })
  /**
   * What POST /api/jobs/{id}/resume answers; it is recorded in saves too. By
   * default, a new version, stored with the next id: 7 for the first one.
   */
  resume: (jobId: number, body: ResumeIn) => Promise<Answer> | Answer = (jobId, body) => {
    const id = Math.max(6, ...this.versions.map((one) => one.id)) + 1
    const stored = version({ id, job_posting_id: jobId, language: body.language ?? 'en' })
    this.versions = [...this.versions, stored]
    return { body: resume({ ...summaryOf(stored), validation: stored.validation }) }
  }

  /** What GET /api/applications answers. */
  applications: () => Answer = () => ({
    body: this.jobs
      .flatMap(({ title, company, is_open, application }): ApplicationSummary[] => {
        if (!application) return []
        const { id, job_posting_id, resume_version_id, status, applied_at } = application
        const about = { title, company, is_open }
        return [{ id, job_posting_id, resume_version_id, status, applied_at, ...about }]
      })
      .toSorted((a, b) => Date.parse(b.applied_at) - Date.parse(a.applied_at)),
  })

  constructor() {
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => this.fetch(input, init))
  }

  summary(fields: Partial<SyncSummary> = {}): SyncSummary {
    return { sources: [], new_postings: 0, closed_postings: 0, orphans_closed: 0, ...fields }
  }

  statusOf(id: number): JobStatus | undefined {
    return this.jobs.find((job) => job.id === id)?.status
  }

  /** The PATCH requests so far, such as '1 seen'. */
  marks: string[] = []

  private async fetch(input: string, init?: RequestInit): Promise<Response> {
    const method = init?.method ?? 'GET'
    this.requests.push(`${method} ${input}`)
    const { status = 200, body } = await this.answer(method, new URL(input, 'http://api'), init)
    return new Response(status === 204 ? null : JSON.stringify(body), { status })
  }

  private answer(method: string, url: URL, init?: RequestInit): Promise<Answer> | Answer {
    const id = /^\/api\/jobs\/(\d+)$/.exec(url.pathname)?.[1]
    if (id) return this.one(method, Number(id), init)
    const resumeOf = /^\/api\/jobs\/(\d+)\/resume$/.exec(url.pathname)?.[1]
    if (resumeOf && method === 'POST') {
      const body = JSON.parse(String(init?.body)) as ResumeIn
      this.saves.push({ request: `${method} ${url.pathname}`, body })
      return this.resume(Number(resumeOf), body)
    }
    const appliedTo = /^\/api\/jobs\/(\d+)\/application$/.exec(url.pathname)?.[1]
    if (appliedTo && method === 'POST') {
      return this.save(method, url, init, (body: ApplicationIn) =>
        this.apply(Number(appliedTo), body),
      )
    }
    const applicationId = /^\/api\/applications\/(\d+)$/.exec(url.pathname)?.[1]
    if (applicationId) {
      return this.save(method, url, init, (body: ApplicationIn | undefined) =>
        this.changeApplication(Number(applicationId), body),
      )
    }
    const versionId = /^\/api\/resume-versions\/(\d+)$/.exec(url.pathname)?.[1]
    if (versionId && method === 'GET') return this.version(Number(versionId))
    if (versionId && method === 'PUT') {
      return this.save(method, url, init, (content: ContentIn) =>
        this.edit(Number(versionId), content),
      )
    }
    const search = /^\/api\/search-profiles(?:\/(\d+))?$/.exec(url.pathname)
    if (search && method !== 'GET') {
      return this.save(method, url, init, (body: SearchProfileIn | undefined) =>
        this.changeProfiles(Number(search[1]), body),
      )
    }
    const item = /^\/api\/(experiences|projects|education|certifications)(?:\/(\d+))?$/.exec(
      url.pathname,
    )
    if (item) return this.item(method, url, item[1] as Section, Number(item[2]), init)
    const section = /^\/api\/(\w+)\/order$/.exec(url.pathname)?.[1]
    if (section) return this.order(method, url, section as Section, init)
    switch (`${method} ${url.pathname}`) {
      case 'GET /api/jobs':
        return this.list(url.searchParams)
      case 'GET /api/applications':
        return this.applications()
      case 'GET /api/resume-versions':
        return { body: this.versionsOf(Number(url.searchParams.get('job_posting_id'))) }
      case 'GET /api/search-profiles':
        return { body: this.profiles }
      case 'GET /api/sources':
        return { body: this.sources }
      case 'GET /api/sync/runs':
        return { body: this.runs }
      case 'POST /api/sync':
        return this.sync()
      case 'GET /api/facts':
        return { body: this.facts }
      case 'GET /api/model':
        return { body: this.model }
      case 'POST /api/facts/import': {
        // A form with a file, and not JSON.
        const form = init?.body as FormData
        const { name } = form.get('file') as File
        this.saves.push({ request: `${method} ${url.pathname}`, body: name })
        return this.draft()
      }
      case 'POST /api/facts/import/text':
        this.saves.push({
          request: `${method} ${url.pathname}`,
          body: JSON.parse(String(init?.body)),
        })
        return this.draft()
      case 'POST /api/facts/import/confirm':
        return this.save(method, url, init, (body: FactsIn) => {
          const stored = (items: object[]) =>
            items.map((item, index) => this.stored(index + 1, item))
          this.facts = {
            profile: body.profile,
            experiences: stored(body.experiences),
            projects: stored(body.projects),
            education: stored(body.education),
            skills: stored(body.skills),
            certifications: stored(body.certifications),
          } as Facts
          return { status: 201, body: this.facts }
        })
      case 'PUT /api/profile':
        return this.save(method, url, init, (body: ProfileIn) => {
          this.facts = { ...this.facts, profile: body }
          return { body }
        })
      case 'PUT /api/skills':
        return this.save(method, url, init, (body: SkillIn[]) => {
          // With new ids every time, as in the real one.
          const stored = body.map((skill) => ({ id: ++this.lastId, ...skill }))
          this.facts = { ...this.facts, skills: stored }
          return { body: stored }
        })
      default:
        return { status: 404, body: { detail: 'Not Found' } }
    }
  }

  /** POST, PUT and DELETE of a job, a project, a degree or a certification. */
  private item(
    method: string,
    url: URL,
    section: Section,
    id: number,
    init?: RequestInit,
  ): Promise<Answer> {
    const items: { id: number }[] = this.facts[section]
    const keep = (changed: { id: number }[]) => {
      this.facts = { ...this.facts, [section]: changed }
    }
    return this.save(method, url, init, (body: { bullets?: string[] } | undefined) => {
      if (method === 'POST') {
        const stored = this.stored(Math.max(0, ...items.map((one) => one.id)) + 1, body)
        keep([...items, stored])
        return { status: 201, body: stored }
      }
      if (!items.some((one) => one.id === id)) {
        return { status: 404, body: { detail: `${section} ${id} not found` } }
      }
      if (method === 'DELETE') {
        keep(items.filter((one) => one.id !== id))
        return { status: 204, body: null }
      }
      const stored = this.stored(id, body)
      keep(items.map((one) => (one.id === id ? stored : one)))
      return { body: stored }
    })
  }

  private order(method: string, url: URL, section: Section, init?: RequestInit): Promise<Answer> {
    return this.save(method, url, init, (ids: number[]) => {
      const items: { id: number }[] = this.facts[section]
      const ordered = ids.flatMap((id) => items.find((item) => item.id === id) ?? [])
      if (ordered.length !== items.length || ids.length !== items.length) {
        const detail = 'the list has changed since it was read; reload it and try again'
        return { status: 409, body: { detail } }
      }
      this.facts = { ...this.facts, [section]: ordered }
      return { status: 204, body: null }
    })
  }

  // The bullets get new ids every time, as in the real one.
  private lastId = 100
  private stored(id: number, body: { bullets?: string[] } | undefined) {
    if (!body?.bullets) return { ...body, id }
    return { ...body, id, bullets: body.bullets.map((text) => ({ id: ++this.lastId, text })) }
  }

  private async save<Body>(
    method: string,
    url: URL,
    init: RequestInit | undefined,
    store: (body: Body) => Answer,
  ): Promise<Answer> {
    const body = (init?.body ? JSON.parse(String(init.body)) : undefined) as Body
    const request = `${method} ${url.pathname}`
    this.saves.push(body === undefined ? { request } : { request, body })
    return (await this.beforeSaving()) ?? store(body)
  }

  /** POST, with no id, PUT and DELETE, with no body. There is always one default. */
  private changeProfiles(id: number, body: SearchProfileIn | undefined): Answer {
    const before = this.profiles.find((one) => one.id === id)
    if (id && !before) {
      return { status: 404, body: { detail: `search profile ${id} not found` } }
    }
    if (before?.is_default && !body?.is_default) {
      const action = body ? 'unset' : 'deleted'
      const detail = `the default search profile cannot be ${action}; make another one the default first`
      return { status: 409, body: { detail } }
    }
    if (!body) {
      this.profiles = this.profiles.filter((one) => one.id !== id)
      return { status: 204, body: null }
    }
    const stored = {
      ...profile(id || Math.max(...this.profiles.map((one) => one.id)) + 1, body.name),
      ...body,
    }
    const others = this.profiles.map((one) =>
      body.is_default ? { ...one, is_default: false } : one,
    )
    this.profiles = before
      ? others.map((one) => (one.id === id ? stored : one))
      : [...others, stored]
    return { status: before ? 200 : 201, body: stored }
  }

  private list(params: URLSearchParams): Answer {
    const id = Number(params.get('profile_id') ?? this.profiles.find((p) => p.is_default)?.id)
    if (!this.profiles.some((p) => p.id === id)) {
      return { status: 404, body: { detail: `search profile ${id} not found` } }
    }
    const status = params.get('status') as JobStatus | null
    const items = this.jobs
      .filter((job) => this.shownBy[id]?.includes(job.id) ?? true)
      .filter((job) => job.application === null)
      .filter((job) => (status ? job.status === status : job.status !== 'dismissed'))
    const page: JobPage = { items, total: this.total ?? items.length, page: 1, size: 2000 }
    return { body: page }
  }

  private apply(jobId: number, body: ApplicationIn): Answer {
    const job = this.jobs.find((one) => one.id === jobId)
    if (!job) return { status: 404, body: { detail: `posting ${jobId} not found` } }
    if (job.application) {
      return { status: 409, body: { detail: `posting ${jobId} already has an application` } }
    }
    // Its own id: a posting and its application do not share it.
    const stored = this.withStatus({ id: jobId + 50, job_posting_id: jobId, history: [] }, body)
    this.setApplication(jobId, stored)
    return { status: 201, body: stored }
  }

  /** PUT, with a body, and DELETE. */
  private changeApplication(id: number, body: ApplicationIn | undefined): Answer {
    const stored = this.jobs.find((one) => one.application?.id === id)?.application
    if (!stored) return { status: 404, body: { detail: `application ${id} not found` } }
    if (!body) {
      this.setApplication(stored.job_posting_id, null)
      return { status: 204, body: null }
    }
    const changed = this.withStatus(stored, body)
    this.setApplication(stored.job_posting_id, changed)
    return { body: changed }
  }

  // Only a status it did not have goes into its history.
  private withStatus(before: Partial<Application>, body: ApplicationIn): Application {
    const now = new Date().toISOString()
    const history = before.history ?? []
    const added = before.status === body.status ? [] : [{ status: body.status, changed_at: now }]
    return application({ applied_at: now, ...before, ...body, history: [...history, ...added] })
  }

  private setApplication(jobId: number, stored: Application | null) {
    this.jobs = this.jobs.map((one) => (one.id === jobId ? { ...one, application: stored } : one))
  }

  private versionsOf(jobId: number): ResumeVersion[] {
    return this.versions
      .filter((one) => one.job_posting_id === jobId)
      .toSorted((a, b) => b.id - a.id)
      .map(summaryOf)
  }

  private version(id: number): Answer {
    const stored = this.versions.find((one) => one.id === id)
    const sent = this.jobs.some((one) => one.application?.resume_version_id === id)
    return stored ? { body: { ...stored, sent: stored.sent || sent } } : { status: 404, body: { detail: `resume version ${id} not found` } }
  }

  private edit(id: number, content: ContentIn): Answer {
    const stored = this.versions.find((one) => one.id === id)
    if (!stored) return this.version(id)
    const edited = {
      ...stored,
      content,
      validation: this.checks(content),
      edited_at: new Date().toISOString(),
    }
    this.versions = this.versions.map((one) => (one.id === id ? edited : one))
    return { body: edited }
  }

  private async one(method: string, id: number, init?: RequestInit): Promise<Answer> {
    if (method === 'PATCH') {
      const { status } = JSON.parse(String(init?.body)) as { status: JobStatus }
      this.marks.push(`${id} ${status}`)
      try {
        await this.beforeMarking(id, status)
      } catch {
        return { status: 500, body: {} }
      }
      this.jobs = this.jobs.map((job) => (job.id === id ? { ...job, status } : job))
    }
    const job = this.jobs.find((job) => job.id === id)
    return job ? { body: job } : { status: 404, body: { detail: `posting ${id} not found` } }
  }
}
