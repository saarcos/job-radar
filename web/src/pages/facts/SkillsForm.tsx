import { useOutletContext } from 'react-router'

import { type Facts, putSkills, type Skill, type SkillIn } from '../../api/client'
import { FactForm } from '../../components/form/FactForm'
import { ListField, TextField } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { groupSkills, type Row, splitList, toRow } from '../../facts'

/** A group is a title and its skills, as a resume prints them. The API has them one by one. */
type Draft = { groups: Row<{ category: string; names: string }>[] }

const toDraft = (skills: Skill[] | null): Draft => ({
  groups: groupSkills(skills ?? []).map(({ category, names }) =>
    toRow({ category, names: names.join(', ') }),
  ),
})

// Grouped again, so that two rows with the same title are sent together.
const toBody = ({ groups }: Draft): SkillIn[] =>
  groupSkills(
    groups.flatMap(({ category, names }) =>
      splitList(names).map((name) => ({ category: category.trim(), name })),
    ),
  ).flatMap(({ category, names }) => names.map((name) => ({ category, name })))

export function SkillsForm() {
  const { skills } = useOutletContext<Facts>()
  return (
    <FactForm title="Skills" stored={skills} toDraft={toDraft} toBody={toBody} save={putSkills}>
      {({ groups }, change) => (
        <>
          <p className="text-sm text-muted">
            Each group is a line of the resume, such as Backend: Python, FastAPI. Separate the
            skills with commas.
          </p>
          <Rows
            item="group"
            rows={groups}
            blank={{ category: '', names: '' }}
            onChange={(groups) => change({ groups })}
          >
            {(group, index, changeGroup) => (
              <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                <TextField
                  label={`Title of group ${index + 1}`}
                  value={group.category}
                  // Never only spaces: the browser asks for it, and the API has nothing to refuse.
                  onChange={(category) => changeGroup({ category: category.trimStart() })}
                />
                <ListField
                  label={`Skills of group ${index + 1}`}
                  hint=""
                  value={group.names}
                  onChange={(names) => changeGroup({ names: names.trimStart() })}
                />
              </div>
            )}
          </Rows>
        </>
      )}
    </FactForm>
  )
}
