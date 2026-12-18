import {
  experienceBody,
  experienceDraft,
  ExperienceFields,
} from '../../components/facts/ExperienceFields'
import { ItemForm } from './ItemForm'

export function ExperienceForm() {
  return (
    <ItemForm
      section="experiences"
      name="job"
      toDraft={experienceDraft}
      toBody={experienceBody}
    >
      {(draft, change) => <ExperienceFields draft={draft} onChange={change} />}
    </ItemForm>
  )
}
