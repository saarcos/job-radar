import type { Education, ItemBody } from '../../api/client'
import { orNull } from '../../facts'
import { Checkbox, TextField } from '../form/Field'

export type EducationDraft = {
  degree: string
  institution: string
  location: string
  /** A box to check, for the same reason as the current job. */
  unfinished: boolean
  graduation_date: string
}

export const educationDraft = (education: Education | null): EducationDraft => ({
  degree: education?.degree ?? '',
  institution: education?.institution ?? '',
  location: education?.location ?? '',
  unfinished: education !== null && education.graduation_date === null,
  graduation_date: education?.graduation_date ?? '',
})

export const educationBody = (draft: EducationDraft): ItemBody<'education'> => ({
  degree: draft.degree,
  institution: draft.institution,
  location: orNull(draft.location),
  graduation_date: draft.unfinished ? null : draft.graduation_date,
})

export function EducationFields({
  draft,
  onChange: change,
}: {
  draft: EducationDraft
  onChange: (fields: Partial<EducationDraft>) => void
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-4">
        <TextField
          label="Degree"
          name="degree"
          value={draft.degree}
          onChange={(degree) => change({ degree })}
        />
        <TextField
          label="Institution"
          name="institution"
          value={draft.institution}
          onChange={(institution) => change({ institution })}
        />
        <TextField
          optional
          label="Location"
          name="location"
          value={draft.location}
          onChange={(location) => change({ location })}
        />
        {!draft.unfinished && (
          <TextField
            kind="month"
            label="Graduation"
            name="graduation_date"
            value={draft.graduation_date}
            onChange={(graduation_date) => change({ graduation_date })}
          />
        )}
      </div>
      <Checkbox
        label="Not finished yet"
        checked={draft.unfinished}
        onChange={(unfinished) => change({ unfinished })}
      />
    </>
  )
}
