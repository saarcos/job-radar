import { useId } from 'react'

import type { Profile, ProfileIn } from '../../api/client'
import { orNull, type Row, toRow } from '../../facts'
import { Select, TextArea, TextField } from '../form/Field'
import { Rows } from '../form/Rows'

type Language = ProfileIn['facts_language']
const LANGUAGES: Record<Language, string> = { es: 'Spanish', en: 'English' }

export type ProfileDraft = {
  full_name: string
  headline: string
  location: string
  email: string
  phone: string
  links: Row<{ label: string; url: string }>[]
  facts_language: string
  summary: string
}

export const profileDraft = (profile: Profile | null): ProfileDraft => ({
  full_name: profile?.full_name ?? '',
  headline: profile?.headline ?? '',
  location: profile?.location ?? '',
  email: profile?.email ?? '',
  phone: profile?.phone ?? '',
  links: (profile?.links ?? []).map(toRow),
  facts_language: profile?.facts_language ?? '',
  summary: profile?.summary ?? '',
})

export const profileBody = (draft: ProfileDraft): ProfileIn => ({
  ...draft,
  phone: orNull(draft.phone),
  links: draft.links.map(({ label, url }) => ({ label: label || siteOf(url), url })),
  // Never empty when it is sent: the form requires one.
  facts_language: draft.facts_language as Language,
  summary: orNull(draft.summary),
})

/**
 * What a link is called when nobody named it: its site, as github.com. Only
 * the address is printed, so nobody is asked; one that came named keeps its
 * name until its address changes.
 */
function siteOf(url: string): string {
  try {
    return new URL(url.trim()).hostname.replace(/^www\./, '') || url.trim()
  } catch {
    // Not an address: the API refuses it, next to its field.
    return url.trim()
  }
}

export function ProfileFields({
  draft,
  onChange: change,
}: {
  draft: ProfileDraft
  onChange: (fields: Partial<ProfileDraft>) => void
}) {
  const links = useId()
  return (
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
      <div className="grid grid-cols-2 gap-x-3.5 gap-y-4">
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
      </div>
      <fieldset aria-describedby={links}>
        <legend className="text-sm font-medium office:font-bold">Links</legend>
        <p id={links} className="mb-2 text-sm text-muted office:text-[13px] office:text-[#3c3f34]">
          Your profiles and your portfolio, such as https://github.com/ada. The resume prints them
          without https://.
        </p>
        <Rows
          item="link"
          labelled
          rows={draft.links}
          blank={{ label: '', url: '' }}
          onChange={(links) => change({ links })}
        >
          {(link, index, changeLink) => (
            <TextField
              kind="url"
              label={`Address of link ${index + 1}`}
              name={`links.${index}.url`}
              value={link.url}
              // A new address is another site: its name is worked out again.
              onChange={(url) => changeLink({ url, label: '' })}
            />
          )}
        </Rows>
      </fieldset>
      <Select
        label="Language you write it in"
        name="facts_language"
        hint="Write the whole resume in one language. Each posting gets it in its own."
        options={Object.entries(LANGUAGES)}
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
  )
}
