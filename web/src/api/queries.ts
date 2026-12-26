import {
  keepPreviousData,
  QueryClient,
  type QueryKey,
  skipToken,
  useIsMutating,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  type ContentIn,
  deleteHandpicked,
  type FactsDraft,
  type Filters,
  getApplications,
  getFacts,
  getJob,
  getJobs,
  getModels,
  getProfiles,
  getRuns,
  getSources,
  getSpend,
  getSuggestions,
  getVersion,
  getVersions,
  postPreview,
  postInterest,
  postResume,
  postSummary,
  postSync,
  putVersion,
  type Models,
  type ResumeIn,
  type ResumeVersion,
  type SearchFilters,
} from './client'
import { useFilters } from '../filters'

/** What other files read again after a change. */
export const FACTS: QueryKey = ['facts']
export const PROFILES: QueryKey = ['profiles']
/** The postings that each profile shows, in every tab. */
export const LISTS: QueryKey = ['jobs']
/** How many postings some filters show, before they are saved. */
const MATCHING: QueryKey = ['matching']
/** A sync, wherever it was started: one at a time, as the API allows. */
const SYNC: QueryKey = ['sync']

export function createQueryClient() {
  // The API is on this machine: it is there with no internet connection, when
  // TanStack Query would pause every request, and if it fails, asking again
  // right away changes nothing.
  const local = { networkMode: 'always', retry: false } as const
  return new QueryClient({ defaultOptions: { queries: local, mutations: local } })
}

export function useJobs(filters: Filters) {
  return useQuery({
    queryKey: ['jobs', filters],
    queryFn: () => getJobs(filters),
    // Coming back to the window must not reload it: in the New tab, the
    // posting being read is already seen and would leave the list.
    refetchOnWindowFocus: false,
  })
}

/** Where a posting is kept: once per profile, whose country it is marked for. */
export const jobKey = (id: number, profile: Filters['profile']): QueryKey => ['job', id, profile]

/** The posting, for the profile in the address. */
export function useJob(id: number) {
  const { profile } = useFilters()
  return useQuery({ queryKey: jobKey(id, profile), queryFn: () => getJob(id, profile) })
}

export const useProfiles = () => useQuery({ queryKey: PROFILES, queryFn: getProfiles })

export const useSources = () => useQuery({ queryKey: ['sources'], queryFn: getSources })

export const useRuns = () =>
  // Every minute, so that "Synced 5 min ago" keeps up.
  useQuery({ queryKey: ['runs'], queryFn: getRuns, refetchInterval: 60_000 })

export function useSync() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationKey: SYNC,
    mutationFn: postSync,
    // Failed or not: a refused sync means that another one is changing things.
    onSettled: () =>
      Promise.all(
        [LISTS, ['job'], ['runs'], MATCHING].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  })
}

/**
 * Take a posting out of those sent from LinkedIn. With no other source it is
 * closed, and leaves every list.
 *
 * @param onRemoved - Runs before the lists are read again: by then, the posting
 *   is not on screen, and nobody sees it turn into a closed one.
 */
export function useRemoveHandpicked(id: number, onRemoved: () => void) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: () => deleteHandpicked(id),
    onSuccess: onRemoved,
    // Failed or not: if it was refused, what is on screen may be old.
    onSettled: () =>
      Promise.all(
        [LISTS, ['job', id], MATCHING].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  })
}

/** Whether a sync is running, started here or anywhere else on the screen. */
export const useSyncing = () => useIsMutating({ mutationKey: SYNC }) > 0

/** The words to offer for a search. They change only with the resume. */
export const useSuggestions = () =>
  useQuery({ queryKey: [...FACTS, 'suggestions'], queryFn: getSuggestions })

/**
 * How many postings the filters show. While the next count comes, the last
 * one stays: the number does not blink at every click.
 */
export const useMatching = (filters: SearchFilters) =>
  useQuery({
    queryKey: [...MATCHING, filters],
    queryFn: () => postPreview(filters),
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: false,
  })

export const useFacts = () => useQuery({ queryKey: FACTS, queryFn: getFacts })

/** The model the app is set up to ask, and whether it can. */
/** The model that a task asks. */
export const useModel = (task: keyof Models) =>
  useQuery({ queryKey: ['model'], queryFn: getModels, select: (models) => models[task] })

export const useSpend = () => useQuery({ queryKey: ['spend'], queryFn: getSpend })

/**
 * Ask a model for a draft of the user's resume, from a PDF or from what they
 * typed. It stores nothing.
 */
export const useDraftFacts = () =>
  useMutation({ mutationFn: (ask: () => Promise<FactsDraft>) => ask() })

/**
 * Store, change or delete something. It is done once what changes with it is
 * read again: the screen shows what is stored.
 */
export function useSave<Body, Saved>(save: (body: Body) => Promise<Saved>, changes: QueryKey[]) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: save,
    // Failed or not: if it was refused, what is on screen may be old.
    onSettled: () =>
      Promise.all(changes.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  })
}

export const useSaveFacts = <Body, Saved>(save: (body: Body) => Promise<Saved>) =>
  useSave(save, [FACTS])

/**
 * Save a resume edited by hand. What the API answers is the version as it is
 * read, with its new checks and pages.
 */
export function useEditVersion(id: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ContentIn) => putVersion(id, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(['resume-version', id], saved)
      // When it was edited.
      return queryClient.invalidateQueries({ queryKey: ['resume-versions', saved.job_posting_id] })
    },
  })
}

/**
 * Have a model write again only why the user wants the job of a version. What
 * was spent is read again: a call that fails is paid for too.
 */
export function useRewriteInterest({ id, job_posting_id }: ResumeVersion) {
  const queryClient = useQueryClient()
  const mutationKey = ['interest', id]
  // The last one, also if it was asked for before leaving the version and coming back.
  const last = useMutationState({
    filters: { mutationKey },
    select: ({ state: { status, error } }) => ({ status, error }),
  }).at(-1)
  const { mutate } = useMutation({
    mutationKey,
    mutationFn: (reason: string | null) => postInterest(id, { reason }),
    onSuccess: (saved) => {
      queryClient.setQueryData(['resume-version', id], saved)
    },
    // If it was refused, what is on screen may be old.
    onError: () => queryClient.invalidateQueries({ queryKey: ['resume-version', id] }),
    onSettled: () =>
      Promise.all(
        [['job', job_posting_id], ['spend']].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  })
  /** So that how the last one went is not said again. */
  function forget() {
    const cache = queryClient.getMutationCache()
    for (const mutation of cache.findAll({ mutationKey })) cache.remove(mutation)
  }
  return { write: mutate, writing: last?.status === 'pending', error: last?.error ?? null, forget }
}

/**
 * Get the resume for a posting, which may ask a model. Its versions are read
 * again, and what was spent: a call that fails is paid for too.
 */
export const useResume = (jobId: number) =>
  useSave(
    (body: ResumeIn) => postResume(jobId, body),
    [['resume-versions', jobId], ['job', jobId], ['spend']],
  )

/**
 * Get the summary of a posting, which may ask a model. The posting is read again
 * with it, and what was spent: a call that fails is paid for too.
 */
export function useSummarize(jobId: number) {
  const queryClient = useQueryClient()
  const mutationKey = ['summarize', jobId]
  // Also one asked for before opening another posting and coming back.
  const reading = useIsMutating({ mutationKey }) > 0
  const { mutate, error } = useMutation({
    mutationKey,
    mutationFn: () => postSummary(jobId),
    onSettled: () =>
      Promise.all(
        [['job', jobId], ['spend']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
  })
  return { summarize: () => mutate(), reading, error }
}

export const useApplications = () =>
  useQuery({ queryKey: ['applications'], queryFn: getApplications })

/**
 * Record, change or delete the application to a posting. What is on screen
 * changes: the posting, the list, which leaves out those with one, and the
 * applications with no reply. The rest, such as the resume sent, is read when
 * it is opened.
 */
export const useSaveApplication = <Body, Saved>(
  jobId: number,
  save: (body: Body) => Promise<Saved>,
) => useSave(save, [['job', jobId], LISTS, ['applications']])

export const useVersions = (jobId: number) =>
  useQuery({ queryKey: ['resume-versions', jobId], queryFn: () => getVersions(jobId) })

/** A version of the resume; none is read while the id is undefined. */
export const useVersion = (id: number | undefined) =>
  useQuery({
    queryKey: ['resume-version', id],
    queryFn: id === undefined ? skipToken : () => getVersion(id),
  })
