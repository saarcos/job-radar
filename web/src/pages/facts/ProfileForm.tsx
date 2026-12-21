import { useOutletContext } from 'react-router'

import { ADVICE } from '../../advice'
import { type Facts, putProfile } from '../../api/client'
import { profileBody, profileDraft, ProfileFields } from '../../components/facts/ProfileFields'
import { FactForm } from './FactForm'

export function ProfileForm() {
  const { profile } = useOutletContext<Facts>()
  return (
    <FactForm
      title="Profile"
      says={ADVICE.profile}
      stored={profile}
      toDraft={profileDraft}
      toBody={profileBody}
      save={putProfile}
    >
      {(draft, change) => <ProfileFields draft={draft} onChange={change} />}
    </FactForm>
  )
}
