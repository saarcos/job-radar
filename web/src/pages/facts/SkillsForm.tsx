import { useOutletContext } from 'react-router'

import { type Facts, putSkills } from '../../api/client'
import { skillsBody, skillsDraft, SkillsFields } from '../../components/facts/SkillsFields'
import { FactForm } from '../../components/form/FactForm'

export function SkillsForm() {
  const { skills } = useOutletContext<Facts>()
  return (
    <FactForm
      title="Skills"
      stored={skills}
      toDraft={skillsDraft}
      toBody={skillsBody}
      save={putSkills}
    >
      {(draft, change) => <SkillsFields draft={draft} onChange={change} />}
    </FactForm>
  )
}
