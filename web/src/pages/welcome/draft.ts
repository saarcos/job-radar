import type { FactsIn, ImportedFacts } from '../../api/client'
import {
  certificationBody,
  type CertificationDraft,
  certificationDraft,
} from '../../components/facts/CertificationFields'
import {
  educationBody,
  type EducationDraft,
  educationDraft,
} from '../../components/facts/EducationFields'
import {
  experienceBody,
  type ExperienceDraft,
  experienceDraft,
} from '../../components/facts/ExperienceFields'
import { profileBody, type ProfileDraft, profileDraft } from '../../components/facts/ProfileFields'
import { projectBody, type ProjectDraft, projectDraft } from '../../components/facts/ProjectFields'
import { skillsBody, type SkillsDraft, skillsDraft } from '../../components/facts/SkillsFields'
import { type Row, toRow } from '../../facts'

/** One item of a list, with what only helps to review it. */
export type Entry<Draft> = {
  draft: Draft
  /** Its dates as they were written, such as '2019 - 2021'; '' if there were none. */
  dates: string
  /** What the model asks the user about it. */
  questions: string[]
}

/** A whole resume that is not stored yet, as the fields of each part need it. */
export type ResumeDraft = {
  profile: ProfileDraft
  experiences: Row<Entry<ExperienceDraft>>[]
  projects: Row<Entry<ProjectDraft>>[]
  education: Row<Entry<EducationDraft>>[]
  skills: SkillsDraft
  certifications: Row<Entry<CertificationDraft>>[]
}

export const entry = <Draft>(
  draft: Draft,
  { dates = '', questions = [] }: { dates?: string; questions?: string[] } = {},
): Entry<Draft> => ({ draft, dates, questions })

export const blank = (): ResumeDraft => ({
  profile: profileDraft(null),
  experiences: [],
  projects: [],
  education: [],
  skills: skillsDraft(null),
  certifications: [],
})

// The fields start from what is stored, which has ids. Nothing here does yet,
// and nobody reads them: the fields keep keys of their own.
const id = 0
const withIds = (bullets: string[]) => bullets.map((text) => ({ id, text, added: false }))

/** What a model read. A text it did not find is '', an empty field. */
export const imported = (facts: ImportedFacts): ResumeDraft => ({
  profile: profileDraft(facts.profile),
  experiences: facts.experiences.map((job) =>
    toRow(
      entry(
        experienceDraft({
          ...job,
          id,
          // null is the current job; '' is one whose end is not known.
          end_date: job.current ? null : job.end_date,
          bullets: withIds(job.bullets),
        }),
        job,
      ),
    ),
  ),
  projects: facts.projects.map((project) =>
    toRow(
      entry(projectDraft({ ...project, id, bullets: withIds(project.bullets) }), project),
    ),
  ),
  education: facts.education.map((degree) =>
    toRow(entry(educationDraft({ ...degree, id }), degree)),
  ),
  skills: skillsDraft(facts.skills.map((skill) => ({ ...skill, id }))),
  certifications: facts.certifications.map((certification) =>
    toRow(entry(certificationDraft({ ...certification, id }), certification)),
  ),
})

export const toBody = (resume: ResumeDraft): FactsIn => ({
  profile: profileBody(resume.profile),
  experiences: resume.experiences.map(({ draft }) => experienceBody(draft)),
  projects: resume.projects.map(({ draft }) => projectBody(draft)),
  education: resume.education.map(({ draft }) => educationBody(draft)),
  skills: skillsBody(resume.skills),
  certifications: resume.certifications.map(({ draft }) => certificationBody(draft)),
})
