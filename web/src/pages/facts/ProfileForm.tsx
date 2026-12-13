import { useOutletContext } from 'react-router'

import { type Facts, type Profile, type ProfileIn, putProfile } from '../../api/client'
import { FactForm } from '../../components/form/FactForm'
import { Select, TextArea, TextField } from '../../components/form/Field'
import { Rows } from '../../components/form/Rows'
import { orNull, type Row, toRow } from '../../facts'

type Language = ProfileIn['facts_language']
const LANGUAGES: Record<Language, string> = { es: 'Spanish', en: 'English' }

type Draft = {
  full_name: string
  headline: string
  location: string
  email: string
  phone: string
  links: Row<{ label: string; url: string }>[]
  facts_language: string
  summary: string
}

const toDraft = (profile: Profile | null): Draft => ({
  full_name: profile?.full_name ?? '',
  headline: profile?.headline ?? '',
  location: profile?.location ?? '',
  email: profile?.email ?? '',
  phone: profile?.phone ?? '',
  links: (profile?.links ?? []).map(toRow),
  facts_language: profile?.facts_language ?? '',
  summary: profile?.summary ?? '',
})

const toBody = (draft: Draft): ProfileIn => ({
  ...draft,
  phone: orNull(draft.phone),
  links: draft.links.map(({ label, url }) => ({ label, url })),
  // Never empty when it is sent: the form requires one.
  facts_language: draft.facts_language as Language,
  summary: orNull(draft.summary),
})

export function ProfileForm() {
  const { profile } = useOutletContext<Facts>()
  return (
    <FactForm
      title="Profile"
      start={toDraft(profile)}
      toBody={toBody}
      save={async (body) => toDraft(await putProfile(body))}
    >
      {(draft, change) => (
        <>
          <TextField
            label="Full name"
            name="full_name"
            value={draft.full_name}
            onChange={(full_name) => change({ full_name })}
          />
          <TextField
            label="Headline"
            name="headline"
            hint="The line under your name, such as Backend developer."
            value={draft.headline}
            onChange={(headline) => change({ headline })}
          />
          <TextField
            label="Location"
            name="location"
            hint="As it is printed, such as Lima, Peru."
            value={draft.location}
            onChange={(location) => change({ location })}
          />
          <TextField
            kind="email"
            label="Email"
            name="email"
            value={draft.email}
            onChange={(email) => change({ email })}
          />
          <TextField
            optional
            label="Phone"
            name="phone"
            value={draft.phone}
            onChange={(phone) => change({ phone })}
          />
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Links</legend>
            <Rows
              item="link"
              rows={draft.links}
              blank={{ label: '', url: '' }}
              onChange={(links) => change({ links })}
            >
              {(link, index, changeLink) => (
                <div className="grid gap-3 sm:grid-cols-[1fr_2fr]">
                  <TextField
                    label={`Label of link ${index + 1}`}
                    name={`links.${index}.label`}
                    value={link.label}
                    onChange={(label) => changeLink({ label })}
                  />
                  <TextField
                    kind="url"
                    label={`Address of link ${index + 1}`}
                    name={`links.${index}.url`}
                    value={link.url}
                    onChange={(url) => changeLink({ url })}
                  />
                </div>
              )}
            </Rows>
          </fieldset>
          <Select
            label="Language you write it in"
            name="facts_language"
            hint="Write the whole resume in one language. Each posting gets it in its own."
            options={LANGUAGES}
            value={draft.facts_language}
            onChange={(facts_language) => change({ facts_language })}
          />
          <TextArea
            optional
            label="Summary"
            name="summary"
            hint="The opening paragraph, before adapting it to a posting."
            value={draft.summary}
            onChange={(summary) => change({ summary })}
          />
        </>
      )}
    </FactForm>
  )
}
