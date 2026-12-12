import { vi } from 'vitest'

import type {
  JobDetail,
  JobPage,
  JobStatus,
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
  requests: string[] = []

  constructor() {
    vi.stubGlobal('fetch', (input: string, init?: RequestInit) => this.fetch(input, init))
  }

  summary(fields: Partial<SyncSummary> = {}): SyncSummary {
    return { sources: [], new_postings: 0, closed_postings: 0, orphans_closed: 0, ...fields }
  }

  private async fetch(input: string, init?: RequestInit): Promise<Response> {
    const method = init?.method ?? 'GET'
    this.requests.push(`${method} ${input}`)
    const { status = 200, body } = await this.answer(method, new URL(input, 'http://api'))
    return new Response(JSON.stringify(body), { status })
  }

  private answer(method: string, url: URL): Promise<Answer> | Answer {
    switch (`${method} ${url.pathname}`) {
      case 'GET /api/jobs':
        return this.list(url.searchParams)
      case 'GET /api/search-profiles':
        return { body: this.profiles }
      case 'GET /api/sync/runs':
        return { body: this.runs }
      case 'POST /api/sync':
        return this.sync()
      default:
        return { status: 404, body: { detail: 'Not Found' } }
    }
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
}
