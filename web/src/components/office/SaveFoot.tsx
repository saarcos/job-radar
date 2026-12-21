import { explain } from '../form/DraftForm'
import { Press } from '../Press'
import { PROBLEM } from './paper'

type Props = {
  /** The request that saves it. */
  saving: { isPending: boolean; isSuccess: boolean; error: Error | null }
  unsaved: boolean
}

/** What saves a form on paper, and how it went. */
export const SaveFoot = ({ saving: { isPending, isSuccess, error }, unsaved }: Props) => (
  <>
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
  </>
)
