import type { components, operations } from './schema'

type Schemas = components['schemas']
export type JobSummary = Schemas['JobSummaryOut']
export type JobPage = Schemas['JobPageOut']
export type JobDetail = Schemas['JobDetailOut']
/** What a model read in a posting; JobSummary is a row of the list. */
export type PostingSummary = Schemas['PostingSummaryOut']
export type Match = Schemas['Match']
export type JobStatus = JobSummary['status']
export type Application = Schemas['ApplicationOut']
export type ApplicationSummary = Schemas['ApplicationSummaryOut']
export type ApplicationIn = Schemas['ApplicationIn']
export type ApplicationStatus = Application['status']
/** What the user can do with a posting; only a sync makes one new. */
export type Mark = Schemas['JobStatusIn']['status']
export type SearchProfile = Schemas['SearchProfileOut']
/** Every field, since one left out goes back to its neutral value. */
export type SearchProfileIn = Required<Schemas['SearchProfileIn']>
/** What a search profile shows, without what it is called. */
export type SearchFilters = Required<Schemas['SearchFiltersIn']>
/** How many postings some filters show, out of all. */
export type Preview = Schemas['Preview']
export type WordSuggestions = Schemas['WordSuggestions']
export type RoleWords = Schemas['RoleWords']
/** A job board that postings come from. */
export type Source = Schemas['SourceOut']
export type Spend = Schemas['Spend']
export type TaskSpend = Schemas['TaskSpend']
export type SyncRun = Schemas['SyncRunOut']
export type SyncSummary = Schemas['SyncSummary']
export type Facts = Schemas['FactsBundle']
/** The first resume of a user, whole. */
export type FactsIn = Schemas['FactsIn']
/** What a model read of a user, to be reviewed. */
export type FactsDraft = Schemas['FactsDraft']
export type ImportedFacts = Schemas['ImportedFacts']
/** The model that reads and writes resumes. */
export type Model = Schemas['ModelOut']
/** The model of each task. */
export type Models = Schemas['ModelsOut']
export type Profile = Schemas['Profile']
export type ProfileIn = Schemas['ProfileIn']
export type Skill = Schemas['Skill']
export type SkillIn = Schemas['SkillIn']
export type Experience = Schemas['Experience']
export type Project = Schemas['Project']
export type Education = Schemas['Education']
export type Certification = Schemas['Certification']
export type Language = Schemas['Profile']['facts_language']
export type ResumeIn = Schemas['ResumeIn']
export type InterestIn = Schemas['InterestIn']
export type Resume = Schemas['ResumeOut']
export type ResumeVersion = Schemas['ResumeVersionOut']
export type ResumeVersionDetail = Schemas['ResumeVersionDetailOut']
/** What a resume adapted to a posting says, as it prints. */
export type Content = Schemas['AdaptedResume']
export type ContentIn = Schemas['ResumeContentIn']
export type AdaptedEntry = Schemas['AdaptedEntry']
export type Bullet = Schemas['Bullet']
export type Validation = Schemas['ValidationOut']
export type Issue = Schemas['Issue']

/** The lists of the resume whose items are saved one by one, as the API calls them. */
type Sections = {
  experiences: { item: Experience; body: Schemas['ExperienceIn'] }
  projects: { item: Project; body: Schemas['ProjectIn'] }
  education: { item: Education; body: Schemas['EducationIn'] }
  certifications: { item: Certification; body: Schemas['CertificationIn'] }
}
export type Section = keyof Sections
export type Item<S extends Section> = Sections[S]['item']
export type ItemBody<S extends Section> = Sections[S]['body']

type JobsQuery = NonNullable<operations['read_jobs_api_jobs_get']['parameters']['query']>
/** What a profile lists apart from what it shows. */
export type Apart = NonNullable<JobsQuery['apart']>

/**
 * What the list shows. An undefined profile is the default one. `handpicked` is
 * for the postings sent from LinkedIn, which no profile filters.
 */
export type Filters = {
  profile?: number
  handpicked?: true
  /** One of the lists apart from what the profile shows. They have no status. */
  apart?: Apart
  status?: JobStatus
}

/** As many as the API sends at once; more than the list has ever had. */
const EVERY_JOB = 2000

/** Something the API refused in the body it was sent. */
export type Problem = {
  /** Where, such as 'links.0.url'; empty if it is the body as a whole. */
  field: string
  /** Pydantic's name for it, such as 'string_too_short'. */
  type: string
  message: string
}

/** The API answered with an error; the message is what it said. */
export class ApiError extends Error {
  readonly status: number
  readonly problems: Problem[]
  /** What the screen tells apart, such as 'no_text' for a scan, if anything. */
  readonly code: string | undefined

  constructor(message: string, status: number, problems: Problem[] = [], code?: string) {
    super(message)
    this.status = status
    this.problems = problems
    this.code = code
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, init)
  if (!response.ok) throw await errorOf(response)
  // Nothing to read, as when something is deleted: T is void.
  if (response.status === 204) return undefined as T
  return response.json()
}

const send = <T>(method: string, path: string, body: unknown) =>
  request<T>(path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

// The API sends { detail: "...", code?: "..." }, or a list of fields for a
// malformed request. Anything else did not come from it: Vite's proxy answers an
// empty 500 when the API is down.
async function errorOf(response: Response): Promise<ApiError> {
  const { status } = response
  const body = await response.json().catch(() => null)
  const detail = body?.detail
  if (typeof detail === 'string') {
    return new ApiError(detail, status, [], typeof body.code === 'string' ? body.code : undefined)
  }
  const problems = Array.isArray(detail) ? detail.map(toProblem) : []
  return new ApiError(`the API answered ${status}`, status, problems)
}

const toProblem = ({ loc, type, msg }: Schemas['ValidationError']): Problem => ({
  // The first part says that it is in the body.
  field: loc.slice(1).join('.'),
  type,
  // Pydantic's own words, before those of a check of ours.
  message: msg.replace(/^Value error, /, ''),
})

/** What to show for anything a request can throw. */
export function messageOf(error: Error): string {
  // fetch throws a TypeError when nothing answered at all.
  if (!(error instanceof ApiError)) return 'The API does not answer'
  return sentence(error.message)
}

export const sentence = (text: string) => text.charAt(0).toUpperCase() + text.slice(1)

export function getJobs({ profile, handpicked, apart, status }: Filters): Promise<JobPage> {
  const params = new URLSearchParams()
  if (handpicked) params.set('handpicked', 'true')
  if (profile !== undefined) params.set('profile_id', String(profile))
  if (apart) params.set('apart', apart)
  if (status !== undefined) params.set('status', status)
  params.set('size', String(EVERY_JOB))
  return request(`/jobs?${params}`)
}

/** Whether it takes the user's country is told for a profile, as in the list. */
const jobPath = (id: number, profile: Filters['profile']) =>
  `/jobs/${id}${profile === undefined ? '' : `?profile_id=${profile}`}`

export const getJob = (id: number, profile: Filters['profile']) =>
  request<JobDetail>(jobPath(id, profile))

export const patchJob = (id: number, status: Mark, profile: Filters['profile']) =>
  send<JobDetail>('PATCH', jobPath(id, profile), { status })

/** The resume for a posting: the one there is, or one a model writes, which costs money. */
export const postResume = (jobId: number, body: ResumeIn) =>
  send<Resume>('POST', `/jobs/${jobId}/resume`, body)

/** The summary of a posting: the one there is, or one a model writes, which may cost money. */
export const postSummary = (jobId: number) =>
  request<PostingSummary>(`/jobs/${jobId}/summary`, { method: 'POST' })

/** The resumes adapted to a posting, in every language, the newest first. */
export const getVersions = (jobId: number) =>
  request<ResumeVersion[]>(`/resume-versions?job_posting_id=${jobId}`)

/** A resume adapted to a posting, whole: what it prints, the facts it came from, its pages. */
export const getVersion = (id: number) => request<ResumeVersionDetail>(`/resume-versions/${id}`)

export const putVersion = (id: number, body: ContentIn) =>
  send<ResumeVersionDetail>('PUT', `/resume-versions/${id}`, body)

/** Have a model write again only why the user wants the job of a version. */
export const postInterest = (id: number, body: InterestIn) =>
  send<ResumeVersionDetail>('POST', `/resume-versions/${id}/interest`, body)

/** Everything the user applied to, the latest first. */
/** Take a posting out of those sent from LinkedIn. */
export const deleteHandpicked = (id: number) =>
  request<void>(`/jobs/${id}/linkedin`, { method: 'DELETE' })

export const getApplications = () => request<ApplicationSummary[]>('/applications')

export const postApplication = (jobId: number, body: ApplicationIn) =>
  send<Application>('POST', `/jobs/${jobId}/application`, body)

export const putApplication = (id: number, body: ApplicationIn) =>
  send<Application>('PUT', `/applications/${id}`, body)

export const deleteApplication = (id: number) =>
  request<void>(`/applications/${id}`, { method: 'DELETE' })

export const getProfiles = () => request<SearchProfile[]>('/search-profiles')

/** Store a search profile: a new one if it has no id yet. */
export const saveSearchProfile = (id: number | null, body: SearchProfileIn) =>
  id === null
    ? send<SearchProfile>('POST', '/search-profiles', body)
    : send<SearchProfile>('PUT', `/search-profiles/${id}`, body)

export const deleteSearchProfile = (id: number) =>
  request<void>(`/search-profiles/${id}`, { method: 'DELETE' })

/** The words to offer for a search: from the resume, and every role. */
export const getSuggestions = () => request<WordSuggestions>('/search-profiles/suggestions')

/** Count what some filters would show, without storing them. */
export const postPreview = (filters: SearchFilters) =>
  send<Preview>('POST', '/search-profiles/preview', filters)

/** The sources a search profile can choose from. */
export const getSources = () => request<Source[]>('/sources')

export const getRuns = () => request<SyncRun[]>('/sync/runs')

export const postSync = () => request<SyncSummary>('/sync', { method: 'POST' })

export const getFacts = () => request<Facts>('/facts')

export const getModels = () => request<Models>('/model')

/** What the models have cost, as an estimate. */
export const getSpend = () => request<Spend>('/spend')

/** Read a resume in PDF, to be reviewed. A model does it, which costs money. */
export function postPdf(file: File): Promise<FactsDraft> {
  const body = new FormData()
  body.set('file', file)
  return request('/facts/import', { method: 'POST', body })
}

/** Word what the user typed as a resume, to be reviewed. A model does it, which costs money. */
export const postTyped = (text: string) =>
  send<FactsDraft>('POST', '/facts/import/text', { text })

/** Store the whole resume of a user who has none. */
export const postFirstFacts = (body: FactsIn) =>
  send<Facts>('POST', '/facts/import/confirm', body)

export const putProfile = (body: ProfileIn) => send<Profile>('PUT', '/profile', body)

/** Store an item: a new one, at the end of its section, if it has no id yet. */
export const saveItem = <S extends Section>(section: S, id: number | null, body: ItemBody<S>) =>
  id === null
    ? send<Item<S>>('POST', `/${section}`, body)
    : send<Item<S>>('PUT', `/${section}/${id}`, body)

export const deleteItem = (section: Section, id: number) =>
  request<void>(`/${section}/${id}`, { method: 'DELETE' })

/** Store the order of a section: the id of every item in it, once. */
export const putOrder = (section: Section, ids: number[]) =>
  send<void>('PUT', `/${section}/order`, ids)

/** Store these skills in place of all there were. */
export const putSkills = (body: SkillIn[]) => send<Skill[]>('PUT', '/skills', body)
