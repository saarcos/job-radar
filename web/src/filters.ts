import { useSearchParams } from 'react-router'

import type { Apart, Filters, JobStatus, SearchProfile } from './api/client'

const STATUSES: readonly string[] = ['new', 'seen', 'dismissed'] satisfies JobStatus[]
const isStatus = (value: string | null): value is JobStatus => STATUSES.includes(value ?? '')

const APART: readonly string[] = ['elsewhere', 'weak'] satisfies Apart[]
const isApart = (value: string | null): value is Apart => APART.includes(value ?? '')

/** The filters in the address, their only home; one that makes no sense is ignored. */
export function useFilters(): Filters {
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
  }
}

/** The address of the form of a profile, next to the postings it shows. */
export const formOfProfile = (id: number, { status }: Filters): string =>
  `/searches/${id}${searchFor({ profile: id, status })}`

/** The end of an address that keeps these filters. */
export function searchFor({ profile, handpicked, apart, status }: Filters): string {
  const params = new URLSearchParams()
  if (handpicked) params.set('handpicked', '1')
  if (profile !== undefined) params.set('profile', String(profile))
  if (apart) params.set('apart', apart)
  if (status !== undefined) params.set('status', status)
  return params.size > 0 ? `?${params}` : ''
}

/** Whether a profile sets anything apart in Weak. */
export const setsApart = (profile: SearchProfile) =>
  profile.min_tech_match !== null || profile.beginner_keywords.length > 0
