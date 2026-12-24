import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'

import {
  type Filters,
  type JobPage,
  type JobStatus,
  type JobSummary,
  type Mark,
  messageOf,
  patchJob,
} from './api/client'
import { jobKey } from './api/queries'

type Job = Pick<JobSummary, 'id' | 'title' | 'status'>
type Marking = { job: Job; status: Mark; profile: Filters['profile'] }

export type Marks = ReturnType<typeof useMarks>

/**
 * What the user marked since the page loaded, shown before the API stores it.
 *
 * The postings the API sent are never edited: the marks are kept apart, in
 * order, and the last one of a posting wins over the status it came with. If
 * one cannot be stored, taking it out of the list is all it takes to undo it,
 * whatever was marked before or after.
 */
export function useMarks(profile: Filters['profile']) {
  const queryClient = useQueryClient()
  const [marks, setMarks] = useState<Marking[]>([])
  const [failure, setFailure] = useState<string | null>(null)

  const { mutate } = useMutation({
    mutationFn: ({ job, status, profile }: Marking) => patchJob(job.id, status, profile),
    // One at a time, in order. Opening and dismissing a posting send two
    // requests; if the first one arrived last, the dismissal would be lost.
    scope: { id: 'marks' },
    onMutate: (marking) => setMarks((before) => [...before, marking]),
    onError: (error, marking) => {
      setMarks((before) => before.filter((other) => other !== marking))
      const { job, status } = marking
      const action = status === 'seen' ? `mark “${job.title}” as seen` : `dismiss “${job.title}”`
      setFailure(`Could not ${action}: ${messageOf(error)}`)
    },
    onSuccess: (job, { profile }) => {
      queryClient.setQueryData(jobKey(job.id, profile), job)
      // If the Seen or the Dismissed tab was opened meanwhile, it loaded without
      // it. The others are left alone: in New, what the user is reading would go.
      return queryClient.invalidateQueries({
        queryKey: ['jobs'],
        predicate: ({ queryKey }) =>
          ['seen', 'dismissed'].includes((queryKey[1] as Filters).status ?? ''),
      })
    },
  })

  const statusOf = (job: Pick<Job, 'id' | 'status'>): JobStatus =>
    marks.findLast((marking) => marking.job.id === job.id)?.status ?? job.status

  return {
    mark: (job: Job, status: Mark) => mutate({ job, status, profile }),
    statusOf,
    /**
     * Why a mark could not be stored, until the user closes it. Not cleared by
     * the next mark: opening the next posting makes one by itself, and the
     * message would be gone before anyone read it.
     */
    failure,
    clearFailure: () => setFailure(null),
  }
}

/** The page as the user left it: marked, and without what no longer belongs. */
export function applyMarks(
  page: JobPage,
  statusOf: Marks['statusOf'],
  tab: Filters['status'],
): JobPage {
  const items = page.items
    .map((job) => ({ ...job, status: statusOf(job) }))
    // Only a dismissal moves a posting between lists. One opened in the New
    // tab is already seen, but stays until the list is loaded again.
    .filter((job) => (job.status === 'dismissed') === (tab === 'dismissed'))
  return { ...page, items, total: page.total - (page.items.length - items.length) }
}
