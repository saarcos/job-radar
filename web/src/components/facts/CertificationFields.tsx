import type { Certification, ItemBody } from '../../api/client'
import { orNull } from '../../facts'
import { TextField } from '../form/Field'

export type CertificationDraft = { name: string; issuer: string; issued_date: string; url: string }

export const certificationDraft = (certification: Certification | null): CertificationDraft => ({
  name: certification?.name ?? '',
  issuer: certification?.issuer ?? '',
  issued_date: certification?.issued_date ?? '',
  url: certification?.url ?? '',
})

export const certificationBody = (draft: CertificationDraft): ItemBody<'certifications'> => ({
  name: draft.name,
  issuer: draft.issuer,
  issued_date: orNull(draft.issued_date),
  url: orNull(draft.url),
})

export function CertificationFields({
  draft,
  onChange: change,
}: {
  draft: CertificationDraft
  onChange: (fields: Partial<CertificationDraft>) => void
}) {
  return (
    <>
      <div className="grid grid-cols-2 gap-x-3.5">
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
      </div>
      <div className="grid grid-cols-[212px_minmax(0,1fr)] gap-x-3.5">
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
      </div>
    </>
  )
}
