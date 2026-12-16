import type { ItemBody, Project } from '../../api/client'
import { type BulletRow, Bullets, toTexts } from '../../components/form/Bullets'
import { ListField, TextField } from '../../components/form/Field'
import { orNull, splitList, toRow } from '../../facts'
import { ItemForm } from './ItemForm'

type Draft = {
  name: string
  kind: string
  repo_url: string
  live_url: string
  stack: string
  bullets: BulletRow[]
}

const toDraft = (project: Project | null): Draft => ({
  name: project?.name ?? '',
  kind: project?.kind ?? '',
  repo_url: project?.repo_url ?? '',
  live_url: project?.live_url ?? '',
  stack: project?.stack.join(', ') ?? '',
  bullets: project?.bullets.map(({ text }) => toRow({ text })) ?? [],
})

const toBody = (draft: Draft): ItemBody<'projects'> => ({
  name: draft.name,
  kind: orNull(draft.kind),
  repo_url: orNull(draft.repo_url),
  live_url: orNull(draft.live_url),
  stack: splitList(draft.stack),
  bullets: toTexts(draft.bullets),
})

export function ProjectForm() {
  return (
    <ItemForm section="projects" name="project" toDraft={toDraft} toBody={toBody}>
      {(draft, change) => (
        <>
          <TextField
            label="Name"
            name="name"
            value={draft.name}
            onChange={(name) => change({ name })}
          />
          <TextField
            optional
            label="Kind"
            name="kind"
            hint="As it is printed, such as Personal project."
            value={draft.kind}
            onChange={(kind) => change({ kind })}
          />
          <TextField
            optional
            kind="url"
            label="Address of its code"
            name="repo_url"
            value={draft.repo_url}
            onChange={(repo_url) => change({ repo_url })}
          />
          <TextField
            optional
            kind="url"
            label="Address where it runs"
            name="live_url"
            value={draft.live_url}
            onChange={(live_url) => change({ live_url })}
          />
          <ListField
            optional
            label="Technologies"
            name="stack"
            value={draft.stack}
            onChange={(stack) => change({ stack })}
          />
          <Bullets rows={draft.bullets} onChange={(bullets) => change({ bullets })} />
        </>
      )}
    </ItemForm>
  )
}
