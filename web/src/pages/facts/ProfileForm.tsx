import { useOutletContext } from 'react-router'

import { type Facts, putProfile } from '../../api/client'
import { profileBody, profileDraft, ProfileFields } from '../../components/facts/ProfileFields'
import { FactForm } from '../../components/form/FactForm'

export function ProfileForm() {
  const { profile } = useOutletContext<Facts>()
  return (
    <FactForm
      title="Profile"
      stored={profile}
      toDraft={profileDraft}
      toBody={profileBody}
      save={putProfile}
    >
      {(draft, change) => <ProfileFields draft={draft} onChange={change} />}
    </FactForm>
  )
}
