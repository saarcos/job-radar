import {
  projectBody,
  projectDraft,
  ProjectFields,
} from '../../components/facts/ProjectFields'
import { ItemForm } from './ItemForm'

export function ProjectForm() {
  return (
    <ItemForm
      section="projects"
      name="project"
      toDraft={projectDraft}
      toBody={projectBody}
    >
      {(draft, change) => <ProjectFields draft={draft} onChange={change} />}
    </ItemForm>
  )
}
