import { vi } from 'vitest'

import type {
  Facts,
  JobDetail,
  JobPage,
  JobStatus,
  Profile,
  ProfileIn,
  SearchProfile,
  SyncRun,
  SyncSummary,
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
    ...fields,
  }
}

export function profile(id: number, name: string, is_default = false): SearchProfile {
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
  runs: SyncRun[] = [run('getonboard'), run('weworkremotely')]
  /** What POST /api/sync does. */
  sync: () => Promise<Answer> | Answer = () => ({ body: this.summary() })
  /** Runs before a PATCH is stored: wait in it to delay one, throw to refuse it. */
  beforeMarking: (id: number, status: JobStatus) => Promise<void> | void = () => {}
  facts: Facts = {
    profile: null,
    experiences: [],
    projects: [],
    education: [],
    skills: [],
    certifications: [],
  }
  /** Runs before a fact is stored: wait in it to delay it, return an answer to refuse it. */
  beforeSaving: () => Promise<Answer | void> | Answer | void = () => {}
  /** What was sent to change the facts, in order. */
  saves: { request: string; body: unknown }[] = []
  requests: string[] = []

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
    return new Response(JSON.stringify(body), { status })
  }

  private answer(method: string, url: URL, init?: RequestInit): Promise<Answer> | Answer {
    const id = /^\/api\/jobs\/(\d+)$/.exec(url.pathname)?.[1]
    if (id) return this.one(method, Number(id), init)
    switch (`${method} ${url.pathname}`) {
      case 'GET /api/jobs':
        return this.list(url.searchParams)
      case 'GET /api/search-profiles':
        return { body: this.profiles }
      case 'GET /api/sync/runs':
        return { body: this.runs }
      case 'POST /api/sync':
        return this.sync()
      case 'GET /api/facts':
        return { body: this.facts }
      case 'PUT /api/profile':
        return this.save(method, url, init, (body: ProfileIn) => {
          this.facts = { ...this.facts, profile: body }
          return { body }
        })
      default:
        return { status: 404, body: { detail: 'Not Found' } }
    }
  }

  private async save<Body>(
    method: string,
    url: URL,
    init: RequestInit | undefined,
    store: (body: Body) => Answer,
  ): Promise<Answer> {
    const body = JSON.parse(String(init?.body)) as Body
    this.saves.push({ request: `${method} ${url.pathname}`, body })
    return (await this.beforeSaving()) ?? store(body)
  }

  private list(params: URLSearchParams): Answer {
    const id = Number(params.get('profile_id') ?? this.profiles.find((p) => p.is_default)?.id)
    if (!this.profiles.some((p) => p.id === id)) {
      return { status: 404, body: { detail: `search profile ${id} not found` } }
    }
    const status = params.get('status') as JobStatus | null
    const items = this.jobs
      .filter((job) => this.shownBy[id]?.includes(job.id) ?? true)
      .filter((job) => (status ? job.status === status : job.status !== 'dismissed'))
    const page: JobPage = { items, total: this.total ?? items.length, page: 1, size: 2000 }
    return { body: page }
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
