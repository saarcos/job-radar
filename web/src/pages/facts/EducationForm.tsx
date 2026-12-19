import {
  educationBody,
  educationDraft,
  EducationFields,
} from '../../components/facts/EducationFields'
import { ItemForm } from './ItemForm'

export function EducationForm() {
  return (
    <ItemForm
      section="education"
      name="degree"
      toDraft={educationDraft}
      toBody={educationBody}
    >
      {(draft, change) => <EducationFields draft={draft} onChange={change} />}
    </ItemForm>
  )
}
