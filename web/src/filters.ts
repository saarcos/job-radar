import { useSearchParams } from 'react-router'

import type { Filters, JobStatus } from './api/client'

const STATUSES: readonly string[] = ['new', 'seen', 'dismissed'] satisfies JobStatus[]
const isStatus = (value: string | null): value is JobStatus => STATUSES.includes(value ?? '')

/** The filters in the address, their only home; one that makes no sense is ignored. */
export function useFilters(): Filters {
  const [params] = useSearchParams()
  const profile = params.get('profile') ?? ''
  const status = params.get('status')
  return {
    profile: /^\d+$/.test(profile) ? Number(profile) : undefined,
    status: isStatus(status) ? status : undefined,
  }
}

/** The address of the form of a profile, next to the postings it shows. */
export const formOfProfile = (id: number, filters: Filters): string =>
  `/searches/${id}${searchFor({ ...filters, profile: id })}`

/** The end of an address that keeps these filters. */
export function searchFor({ profile, status }: Filters): string {
  const params = new URLSearchParams()
  if (profile !== undefined) params.set('profile', String(profile))
  if (status !== undefined) params.set('status', status)
  return params.size > 0 ? `?${params}` : ''
}
