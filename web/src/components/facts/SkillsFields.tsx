import type { Skill, SkillIn } from '../../api/client'
import { groupSkills, type Row, splitList, toRow } from '../../facts'
import { ListField, TextField } from '../form/Field'
import { Rows } from '../form/Rows'

/** A group is a title and its skills, as a resume prints them. The API has them one by one. */
export type SkillsDraft = { groups: Row<{ category: string; names: string }>[] }

export const skillsDraft = (skills: Skill[] | null): SkillsDraft => ({
  groups: groupSkills(skills ?? []).map(({ category, names }) =>
    toRow({ category, names: names.join(', ') }),
  ),
})

// Grouped again, so that two rows with the same title are sent together.
export const skillsBody = ({ groups }: SkillsDraft): SkillIn[] =>
  groupSkills(
    groups.flatMap(({ category, names }) =>
      splitList(names).map((name) => ({ category: category.trim(), name })),
    ),
  ).flatMap(({ category, names }) => names.map((name) => ({ category, name })))

export function SkillsFields({
  draft: { groups },
  onChange: change,
}: {
  draft: SkillsDraft
  onChange: (fields: Partial<SkillsDraft>) => void
}) {
  return (
    <>
      <p className="text-sm text-muted">
        Each group is a line of the resume, such as Backend: Python, FastAPI. Separate the
        skills with commas.
      </p>
      <Rows
        item="group"
        labelled
        rows={groups}
        blank={{ category: '', names: '' }}
        onChange={(groups) => change({ groups })}
      >
        {(group, index, changeGroup) => (
          <div className="grid grid-cols-[178px_minmax(0,1fr)] gap-3">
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
  )
}
