import {
  certificationBody,
  certificationDraft,
  CertificationFields,
} from '../../components/facts/CertificationFields'
import { ItemForm } from './ItemForm'

export function CertificationForm() {
  return (
    <ItemForm
      section="certifications"
      name="certification"
      toDraft={certificationDraft}
      toBody={certificationBody}
    >
      {(draft, change) => <CertificationFields draft={draft} onChange={change} />}
    </ItemForm>
  )
}
