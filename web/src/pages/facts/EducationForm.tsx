import type { Education, ItemBody } from '../../api/client'
import { Checkbox, TextField } from '../../components/form/Field'
import { orNull } from '../../facts'
import { ItemForm } from './ItemForm'

type Draft = {
  degree: string
  institution: string
  location: string
  /** A box to check, for the same reason as the current job. */
  unfinished: boolean
  graduation_date: string
}

const toDraft = (education: Education | null): Draft => ({
  degree: education?.degree ?? '',
  institution: education?.institution ?? '',
  location: education?.location ?? '',
  unfinished: education !== null && education.graduation_date === null,
  graduation_date: education?.graduation_date ?? '',
})

const toBody = (draft: Draft): ItemBody<'education'> => ({
  degree: draft.degree,
  institution: draft.institution,
  location: orNull(draft.location),
  graduation_date: draft.unfinished ? null : draft.graduation_date,
})

export function EducationForm() {
  return (
    <ItemForm section="education" name="degree" toDraft={toDraft} toBody={toBody}>
      {(draft, change) => (
        <>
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
          <Checkbox
            label="Not finished yet"
            checked={draft.unfinished}
            onChange={(unfinished) => change({ unfinished })}
          />
        </>
      )}
    </ItemForm>
  )
}
