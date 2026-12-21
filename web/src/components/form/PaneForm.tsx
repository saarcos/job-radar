import type { ComponentProps } from 'react'
import { Link } from 'react-router'

import { DraftForm } from './DraftForm'

export type PaneFormProps<Stored, Draft, Body, Saved extends Stored> = Omit<
  ComponentProps<typeof DraftForm<Stored, Draft, Body, Saved>>,
  'className' | 'locked'
> & {
  title: string
  /** Where the list is: on a narrow window, the form takes its place. */
  back: string
}

/** A form next to the list that what it edits is in. */
export function PaneForm<Stored, Draft, Body, Saved extends Stored>({
  title,
  back,
  ...form
}: PaneFormProps<Stored, Draft, Body, Saved>) {
  return (
    // In the relay, the column it is in scrolls: so that what sticks sticks to it.
    <div className="h-full overflow-y-auto px-5 py-6 relay:overflow-visible md:px-10">
      <div className="max-w-2xl space-y-5">
        <Link to={back} className="inline-block text-muted underline md:hidden">
          Back to the list
        </Link>
        <h2 className="text-2xl font-semibold">{title}</h2>
        <DraftForm {...form} className="space-y-5" />
      </div>
    </div>
  )
}
