import { QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  type Filters,
  getFacts,
  getJob,
  getJobs,
  getProfiles,
  getRuns,
  postResume,
  postSync,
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

/** Change the facts. It is done once they are read again: the screen shows what is stored. */
export function useSaveFacts<Body, Saved>(save: (body: Body) => Promise<Saved>) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: save,
    onSettled: () => queryClient.invalidateQueries({ queryKey: ['facts'] }),
  })
}

export const useResume = (jobId: number) =>
  useMutation({ mutationFn: (body: ResumeIn) => postResume(jobId, body) })
