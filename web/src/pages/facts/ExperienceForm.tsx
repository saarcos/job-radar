import type { Experience, ItemBody } from '../../api/client'
import { type BulletRow, Bullets, toTexts } from '../../components/form/Bullets'
import { Checkbox, ListField, TextField } from '../../components/form/Field'
import { orNull, splitList, toRow } from '../../facts'
import { ItemForm } from './ItemForm'

type Draft = {
  role: string
  company: string
  location: string
  start_date: string
  /** A box to check, so that forgetting the end does not make a job current. */
  current: boolean
  end_date: string
  stack: string
  bullets: BulletRow[]
}

const toDraft = (job: Experience | null): Draft => ({
  role: job?.role ?? '',
  company: job?.company ?? '',
  location: job?.location ?? '',
  start_date: job?.start_date ?? '',
  current: job !== null && job.end_date === null,
  end_date: job?.end_date ?? '',
  stack: job?.stack.join(', ') ?? '',
  bullets: job?.bullets.map(({ text }) => toRow({ text })) ?? [],
})

const toBody = (draft: Draft): ItemBody<'experiences'> => ({
  role: draft.role,
  company: draft.company,
  location: orNull(draft.location),
  start_date: draft.start_date,
  end_date: draft.current ? null : draft.end_date,
  stack: splitList(draft.stack),
  bullets: toTexts(draft.bullets),
})

export function ExperienceForm() {
  return (
    <ItemForm section="experiences" name="job" toDraft={toDraft} toBody={toBody}>
      {(draft, change) => (
        <>
          <TextField
            label="Role"
            name="role"
            value={draft.role}
            onChange={(role) => change({ role })}
          />
          <TextField
            label="Company"
            name="company"
            value={draft.company}
            onChange={(company) => change({ company })}
          />
          <TextField
            optional
            label="Location"
            name="location"
            hint="As it is printed, such as Remote."
            value={draft.location}
            onChange={(location) => change({ location })}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <TextField
              kind="month"
              label="Start"
              name="start_date"
              value={draft.start_date}
              onChange={(start_date) => change({ start_date })}
            />
            {!draft.current && (
              <TextField
                kind="month"
                label="End"
                name="end_date"
                value={draft.end_date}
                onChange={(end_date) => change({ end_date })}
              />
            )}
          </div>
          <Checkbox
            label="I work here now"
            checked={draft.current}
            onChange={(current) => change({ current })}
          />
          <ListField
            optional
            label="Technologies"
            name="stack"
            value={draft.stack}
            onChange={(stack) => change({ stack })}
          />
          <Bullets rows={draft.bullets} onChange={(bullets) => change({ bullets })} />
        </>
      )}
    </ItemForm>
  )
}
