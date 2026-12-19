import {
  QueryClient,
  type QueryKey,
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'

import {
  type ContentIn,
  type FactsDraft,
  type Filters,
  getApplications,
  getFacts,
  getJob,
  getJobs,
  getModel,
  getProfiles,
  getRuns,
  getSources,
  getVersion,
  getVersions,
  postResume,
  postSync,
  putVersion,
  type ResumeIn,
} from './client'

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

export const useJob = (id: number) =>
  useQuery({ queryKey: ['job', id], queryFn: () => getJob(id) })

export const useProfiles = () => useQuery({ queryKey: ['profiles'], queryFn: getProfiles })

export const useSources = () => useQuery({ queryKey: ['sources'], queryFn: getSources })

export const useRuns = () =>
  // Every minute, so that "Synced 5 min ago" keeps up.
  useQuery({ queryKey: ['runs'], queryFn: getRuns, refetchInterval: 60_000 })

export function useSync() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: postSync,
    // Failed or not: a refused sync means that another one is changing things.
    onSettled: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ['jobs'] }),
        queryClient.invalidateQueries({ queryKey: ['job'] }),
        queryClient.invalidateQueries({ queryKey: ['runs'] }),
      ]),
  })
}

export const useFacts = () => useQuery({ queryKey: ['facts'], queryFn: getFacts })

/** The model the app is set up to ask, and whether it can. */
export const useModel = () => useQuery({ queryKey: ['model'], queryFn: getModel })

/** Ask a model for a draft of the user's resume. It stores nothing. */
export const useDraftFacts = (ask: () => Promise<FactsDraft>) => useMutation({ mutationFn: ask })

/** What changes with the facts. */
export const FACTS: QueryKey[] = [['facts']]
/** What changes with the search profiles: also the postings each one shows. */
export const SEARCH_PROFILES: QueryKey[] = [['profiles'], ['jobs']]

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
  useSave(save, FACTS)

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

/** Get the resume for a posting, which may ask a model. Its versions are read again. */
export function useResume(jobId: number) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: ResumeIn) => postResume(jobId, body),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['resume-versions', jobId] }),
  })
}

export const useApplications = () =>
  useQuery({ queryKey: ['applications'], queryFn: getApplications })

/**
 * Record, change or delete the application to a posting. What is on screen
 * changes: the posting, and the list, which leaves out those with one. The
 * rest, such as the resume sent, is read when it is opened.
 */
export const useSaveApplication = <Body, Saved>(
  jobId: number,
  save: (body: Body) => Promise<Saved>,
) => useSave(save, [['job', jobId], ['jobs']])

export const useVersions = (jobId: number) =>
  useQuery({ queryKey: ['resume-versions', jobId], queryFn: () => getVersions(jobId) })

/** A version of the resume; none is read while the id is undefined. */
export const useVersion = (id: number | undefined) =>
  useQuery({
    queryKey: ['resume-version', id],
    queryFn: id === undefined ? skipToken : () => getVersion(id),
  })
