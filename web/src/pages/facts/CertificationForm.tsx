import type { Certification, ItemBody } from '../../api/client'
import { TextField } from '../../components/form/Field'
import { orNull } from '../../facts'
import { ItemForm } from './ItemForm'

type Draft = { name: string; issuer: string; issued_date: string; url: string }

const toDraft = (certification: Certification | null): Draft => ({
  name: certification?.name ?? '',
  issuer: certification?.issuer ?? '',
  issued_date: certification?.issued_date ?? '',
  url: certification?.url ?? '',
})

const toBody = (draft: Draft): ItemBody<'certifications'> => ({
  name: draft.name,
  issuer: draft.issuer,
  issued_date: orNull(draft.issued_date),
  url: orNull(draft.url),
})

export function CertificationForm() {
  return (
    <ItemForm section="certifications" name="certification" toDraft={toDraft} toBody={toBody}>
      {(draft, change) => (
        <>
          <TextField
            label="Name"
            name="name"
            value={draft.name}
            onChange={(name) => change({ name })}
          />
          <TextField
            label="Issuer"
            name="issuer"
            value={draft.issuer}
            onChange={(issuer) => change({ issuer })}
          />
          <TextField
            optional
            kind="month"
            label="Issued"
            name="issued_date"
            value={draft.issued_date}
            onChange={(issued_date) => change({ issued_date })}
          />
          <TextField
            optional
            kind="url"
            label="Address to check it"
            name="url"
            value={draft.url}
            onChange={(url) => change({ url })}
          />
        </>
      )}
    </ItemForm>
  )
}
