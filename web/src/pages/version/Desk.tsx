import { useId } from 'react'
import { useNavigate } from 'react-router'

import { messageOf, type ResumeVersionDetail } from '../../api/client'
import type { useResume } from '../../api/queries'
import { TextArea } from '../../components/form/Field'
import { DownloadPdf } from '../../components/office/DownloadPdf'
import { KEY, PROBLEM, SHEET } from '../../components/office/paper'
import { SaveFoot } from '../../components/office/SaveFoot'
import { TO_TITLE } from '../../components/office/SheetForm'
import { orNull } from '../../facts'
import { LANGUAGES } from '../../format'
import { NOTE } from './lines'
import { Marked } from './Notes'
import { Shortcuts } from './Shortcuts'

type Props = {
  version: ResumeVersionDetail
  /** The request that saves what was edited by hand. */
  saving: React.ComponentProps<typeof SaveFoot>['saving']
  unsaved: boolean
  /** Whether a model is writing only why the user wants the job: one at a time. */
  rewriting: boolean
  regenerate: ReturnType<typeof useResume>
  note: string
  onNote: (note: string) => void
}

/**
 * What to do with it: save it, its PDF, and writing it again, with what to
 * change or from scratch. The last two wait for the changes to be saved: the
 * PDF is made from what is stored, and the model revises what is stored.
 */
export function Desk({ version, saving, unsaved, rewriting, regenerate, note, onNote }: Props) {
  const navigate = useNavigate()
  const why = useId()
  const { isPending: writing, error } = regenerate

  return (
    <section aria-label="Save, download or write it again" className={`${SHEET} mt-[15px]`}>
      <div className="flex flex-wrap items-end gap-x-[18px] gap-y-3">
        {!version.sent && <SaveFoot saving={saving} unsaved={unsaved} />}
        <div className="ml-auto flex items-center gap-3.5">
          <DownloadPdf
            href={unsaved ? null : `/api/resume-versions/${version.id}.pdf`}
            about={why}
          />
          <p>{`${version.pages} ${version.pages === 1 ? 'page' : 'pages'}`}</p>
        </div>
      </div>
      {unsaved && (
        <p id={why} className="mt-1.5 text-right text-[13px]">
          Save your changes first
        </p>
      )}
      <div className="mt-[22px] border-t-2 border-sheet-ink pt-[18px]">
        <Marked field={NOTE}>
          <TextArea
            label="What to change"
            optional
            value={note}
            onChange={onNote}
            grows={3}
            // The API revises the latest one, which is not this one if this is older.
            hint={`Without it, the model writes the resume again from your facts. With it, the model changes only that in the latest version in ${LANGUAGES[version.language]}.`}
          />
        </Marked>
        <div className="mt-3.5">
          <Shortcuts note={note} onChange={onNote} writing={writing} />
        </div>
        <div className="mt-4 flex items-center justify-end gap-[18px]">
          <p role="status">
            {writing
              ? 'A model is writing it again: this can take a minute.'
              : unsaved && 'Save your changes first'}
          </p>
          <button
            type="button"
            disabled={unsaved || writing || rewriting}
            onClick={() =>
              regenerate.mutate(
                { language: version.language, regenerate: true, note: orNull(note) },
                {
                  onSuccess: ({ id }) => navigate(`/resume-versions/${id}`, { state: TO_TITLE }),
                },
              )
            }
            className={`${KEY} min-h-10 min-w-[150px] shrink-0 px-[18px] pb-0.5`}
          >
            {writing ? 'Writing' : 'Regenerate'}
          </button>
        </div>
        {error && (
          <p role="alert" className={`${PROBLEM} text-right`}>
            {messageOf(error)}
          </p>
        )}
      </div>
    </section>
  )
}
