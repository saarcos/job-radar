import { useOutletContext } from 'react-router'

import { ADVICE } from '../../advice'
import { type Facts, putSkills } from '../../api/client'
import { skillsBody, skillsDraft, SkillsFields } from '../../components/facts/SkillsFields'
import { FactForm } from './FactForm'

export function SkillsForm() {
  const { skills } = useOutletContext<Facts>()
  return (
    <FactForm
      title="Skills"
      says={ADVICE.skills}
      stored={skills}
      toDraft={skillsDraft}
      toBody={skillsBody}
      save={putSkills}
    >
      {(draft, change) => <SkillsFields draft={draft} onChange={change} />}
    </FactForm>
  )
}
