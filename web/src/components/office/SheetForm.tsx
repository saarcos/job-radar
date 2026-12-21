import type { ComponentProps } from 'react'
import { useLocation } from 'react-router'

import { ApiError } from '../../api/client'
import { type DraftForm, explain, useDraft, useLeaving } from '../form/DraftForm'
import { Problems } from '../form/Field'
import { Press } from '../Press'
import { LeaveSheet } from './LeaveSheet'
import { COLUMN } from './NightOffice'
import { PROBLEM, SHEET } from './paper'
import { StepTitle } from './StepTitle'
import { TerminalStrip } from './TerminalStrip'

/** The state of a link that takes the focus with it, to the title of the form it opens. */
export const TO_TITLE = { toTitle: true }

type Props<Stored, Draft, Body, Saved extends Stored> = Omit<
  ComponentProps<typeof DraftForm<Stored, Draft, Body, Saved>>,
  'className' | 'locked'
> & {
  title: string
  /** What the terminal advises about it. */
  says: string
}

/** A part of the resume on a sheet of the office, with the terminal over it. */
export function SheetForm<Stored, Draft, Body, Saved extends Stored>({
  title,
  says,
  actions,
  children,
  ...drafting
}: Props<Stored, Draft, Body, Saved>) {
  const { state } = useLocation()
  const { draft, change, submit, unsaved } = useDraft(drafting)
  const { isPending, isSuccess, error } = drafting.saving
  const leaving = useLeaving(unsaved)

  return (
    <>
      <div className={COLUMN}>
        <div className="max-w-[712px] pt-7 pb-6">
          <TerminalStrip says={says} />
          <form aria-label={title} onSubmit={submit} className={SHEET}>
            <StepTitle focused={state?.toTitle === true}>{title}</StepTitle>
            <Problems value={error instanceof ApiError ? error.problems : []}>
              <div className="mt-[18px] space-y-4">{children(draft, change)}</div>
            </Problems>
            <div className="mt-6 flex flex-wrap items-end gap-x-[18px] border-t-2 border-sheet-ink pt-[18px]">
              <Press type="submit" disabled={isPending} className="min-w-[124px]">
                {isPending ? 'Saving' : 'Save'}
              </Press>
              {isSuccess && !unsaved && (
                <p role="status" className="pb-[9px] font-bold">
                  Saved
                </p>
              )}
              {error && (
                <p role="alert" className={`${PROBLEM} mt-0 min-w-0 flex-1 pb-[9px]`}>
                  Not saved. {explain(error)}
                </p>
              )}
              {actions?.(unsaved)}
            </div>
          </form>
        </div>
      </div>
      {leaving && (
        <LeaveSheet
          {...leaving}
          about="What you wrote here is stored only when you save it. The rest of your resume stays."
          className="absolute bottom-3.5 left-0 z-10 w-[728px]"
        />
      )}
    </>
  )
}
