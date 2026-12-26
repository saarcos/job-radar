import { useId } from 'react'

import type { ResumeVersionDetail } from '../../api/client'
import { TextArea, TextField } from '../../components/form/Field'
import { SHEET } from '../../components/office/paper'
import { type Review, texts } from '../../resume'
import type { Draft } from './draft'
import { Entries } from './Entries'
import { below, Marked } from './Notes'

/** The letters that fit in a box of half a sheet, in the narrowest window: 1280 px. */
const IN_HALF = 34

type Props = {
  version: ResumeVersionDetail
  draft: Draft
  onChange: (fields: Partial<Draft>) => void
  review: Review
}

/** What a resume prints, a sheet for each part, next to the facts it came from. */
export function ContentFields({ version, draft, onChange: change, review }: Props) {
  const { facts, sent } = version
  const stored = texts(version.content)
  // By what is stored: a box does not change its size while it is written in.
  const wide = new Set(
    version.content.translations
      .filter((texts) => Math.max(texts.original.length, texts.translation.length) > IN_HALF)
      .map(({ original }) => original),
  )

  return (
    // Sent, it is only read: this disables every box in it, and hides its buttons.
    <fieldset disabled={sent} className="min-w-0 disabled:[&_button]:hidden">
      <section aria-label="Headline and summary" className={`${SHEET} mt-[15px] space-y-[18px]`}>
        <Marked field="headline" review={review}>
          <TextField
            label="Headline"
            name="headline"
            value={draft.headline}
            onChange={(headline) => change({ headline })}
            hint={below({
              original: facts.profile?.headline,
              field: 'headline',
              where: 'The headline',
              review,
            })}
          />
        </Marked>
        <Marked field="summary" review={review}>
          <TextArea
            label="Summary"
            name="summary"
            optional
            value={draft.summary}
            onChange={(summary) => change({ summary })}
            grows={3}
            hint={below({
              original: facts.profile?.summary,
              field: 'summary',
              where: 'The summary',
              review,
            })}
          />
        </Marked>
      </section>
      {facts.experiences.length > 0 && (
        <Part title="Experience">
          <Entries
            kind="exp"
            name="experiences"
            owners={facts.experiences.map((job) => ({ ...job, title: job.company }))}
            entries={draft.experiences}
            taken={draft.left.experiences}
            onChange={(experiences, taken = draft.left.experiences) =>
              change({ experiences, left: { ...draft.left, experiences: taken } })
            }
            review={review}
            stored={stored}
          />
        </Part>
      )}
      {facts.projects.length > 0 && (
        <Part title="Projects">
          <Entries
            kind="proj"
            name="projects"
            owners={facts.projects.map(({ id, name, bullets }) => ({ id, title: name, bullets }))}
            entries={draft.projects}
            taken={draft.left.projects}
            onChange={(projects, taken = draft.left.projects) =>
              change({ projects, left: { ...draft.left, projects: taken } })
            }
            review={review}
            stored={stored}
          />
        </Part>
      )}
      {draft.translations.length > 0 && (
        <Part title="Translations">
          <div className="mt-3 grid grid-cols-2 gap-3.5">
            {draft.translations.map(({ original, translation }, index) => (
              <div key={original} className={wide.has(original) ? 'col-span-2' : 'min-w-0'}>
                <Marked field={`translation:${original}`} review={review}>
                  <TextField
                    label={<span lang={review.language}>{original}</span>}
                    name={`translations.${index}.translation`}
                    value={translation}
                    onChange={(text) =>
                      change({
                        translations: draft.translations.with(index, {
                          original,
                          translation: text,
                        }),
                      })
                    }
                    hint={below({
                      field: `translation:${original}`,
                      where: 'The translation',
                      review,
                    })}
                  />
                </Marked>
              </div>
            ))}
          </div>
        </Part>
      )}
    </fieldset>
  )
}

function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const heading = useId()
  return (
    <section aria-labelledby={heading} className={`${SHEET} mt-[15px]`}>
      <h3 id={heading} className="text-[32px]">
        {title}
      </h3>
      {children}
    </section>
  )
}
