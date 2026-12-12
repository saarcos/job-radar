import type { components } from './schema'

type Schemas = components['schemas']
export type JobSummary = Schemas['JobSummaryOut']
export type JobPage = Schemas['JobPageOut']
export type JobDetail = Schemas['JobDetailOut']
export type JobStatus = JobSummary['status']
/** What the user can do with a posting; only a sync makes one new. */
export type Mark = Schemas['JobStatusIn']['status']
export type SearchProfile = Schemas['SearchProfileOut']
export type SyncRun = Schemas['SyncRunOut']
export type SyncSummary = Schemas['SyncSummary']

/** What the list shows. An undefined profile is the default one. */
export type Filters = { profile?: number; status?: JobStatus }

/** As many as the API sends at once; more than the list has ever had. */
const EVERY_JOB = 2000

/** The API answered with an error; the message is what it said. */
export class ApiError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw new ApiError(await detailOf(response), response.status)
  return response.json()
}

// The API sends { detail: "..." }, or a list of fields for a malformed
// request. Anything else did not come from it: Vite's proxy answers an empty
// 500 when the API is down.
async function detailOf(response: Response): Promise<string> {
  const body = await response.json().catch(() => null)
  return typeof body?.detail === 'string' ? body.detail : `the API answered ${response.status}`
}

/** What to show for anything a request can throw. */
export function messageOf(error: Error): string {
  // fetch throws a TypeError when nothing answered at all.
  if (!(error instanceof ApiError)) return 'The API does not answer'
  return error.message.charAt(0).toUpperCase() + error.message.slice(1)
}

export function getJobs({ profile, status }: Filters): Promise<JobPage> {
  const params = new URLSearchParams()
  if (profile !== undefined) params.set('profile_id', String(profile))
  if (status !== undefined) params.set('status', status)
  params.set('size', String(EVERY_JOB))
  return request(`/jobs?${params}`)
}

export const getJob = (id: number) => request<JobDetail>(`/jobs/${id}`)

export const patchJob = (id: number, status: Mark) =>
  request<JobDetail>(`/jobs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  })

export const getProfiles = () => request<SearchProfile[]>('/search-profiles')

export const getRuns = () => request<SyncRun[]>('/sync/runs')

export const postSync = () => request<SyncSummary>('/sync', { method: 'POST' })
