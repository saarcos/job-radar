import { useSearchParams } from 'react-router'

import type { Apart, Filters, JobPage, JobStatus, SearchProfile } from './api/client'

/**
 * What the list shows, as the address says it. The API is not asked for a source:
 * it sends every posting of the list, and each one says where it is listed.
 */
export type ListFilters = Filters & { source?: string }

const STATUSES: readonly string[] = ['new', 'seen', 'dismissed'] satisfies JobStatus[]
const isStatus = (value: string | null): value is JobStatus => STATUSES.includes(value ?? '')

const APART: readonly string[] = ['elsewhere', 'weak'] satisfies Apart[]
const isApart = (value: string | null): value is Apart => APART.includes(value ?? '')

/** The filters in the address, their only home; one that makes no sense is ignored. */
export function useFilters(): ListFilters {
  const [params] = useSearchParams()
  const profile = params.get('profile') ?? ''
  const status = params.get('status')
  // No profile filters what was sent from LinkedIn: with both, that one is ignored.
  const handpicked = params.get('handpicked') === '1' ? true : undefined
  const asked = params.get('apart')
  const apart = !handpicked && isApart(asked) ? asked : undefined
  return {
    profile: !handpicked && /^\d+$/.test(profile) ? Number(profile) : undefined,
    handpicked,
    apart,
    status: !apart && isStatus(status) ? status : undefined,
    // What was sent from LinkedIn has no other source to choose.
    source: (!handpicked && params.get('source')) || undefined,
  }
}

/** The address of the form of a profile, next to the postings it shows. */
export const formOfProfile = (id: number, { status, source }: ListFilters): string =>
  `/searches/${id}${searchFor({ profile: id, status, source })}`

/** The end of an address that keeps these filters. */
export function searchFor({ profile, handpicked, apart, status, source }: ListFilters): string {
  const params = new URLSearchParams()
  if (handpicked) params.set('handpicked', '1')
  if (profile !== undefined) params.set('profile', String(profile))
  if (apart) params.set('apart', apart)
  if (status !== undefined) params.set('status', status)
  if (source !== undefined) params.set('source', source)
  return params.size > 0 ? `?${params}` : ''
}

/** The postings of the page that a source lists, whatever others list them too. */
export function fromSource(page: JobPage, source: string | undefined): JobPage {
  if (source === undefined) return page
  const items = page.items.filter((job) => job.sources.includes(source))
  return { ...page, items, total: items.length }
}

/** How many postings of the page each source lists. */
export function countBySource({ items }: JobPage): Map<string, number> {
  const counts = new Map<string, number>()
  for (const source of items.flatMap((job) => job.sources)) {
    counts.set(source, (counts.get(source) ?? 0) + 1)
  }
  return counts
}

/** Whether a profile sets anything apart in Weak. */
export const setsApart = (profile: SearchProfile) =>
  profile.min_tech_match !== null || profile.beginner_keywords.length > 0
