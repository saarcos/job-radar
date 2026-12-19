import type { RouteObject } from 'react-router'

import { NotFound } from './components/NotFound'
import { Applications } from './pages/Applications'
import { Entrance } from './pages/Entrance'
import { Facts, NothingOpen } from './pages/Facts'
import { CertificationForm } from './pages/facts/CertificationForm'
import { EducationForm } from './pages/facts/EducationForm'
import { ExperienceForm } from './pages/facts/ExperienceForm'
import { ProfileForm } from './pages/facts/ProfileForm'
import { ProjectForm } from './pages/facts/ProjectForm'
import { SkillsForm } from './pages/facts/SkillsForm'
import { Investment } from './pages/Investment'
import { JobDetail, NoJobOpen } from './pages/JobDetail'
import { Jobs } from './pages/Jobs'
import { ResumeVersion } from './pages/ResumeVersion'
import { SearchProfileForm } from './pages/search/SearchProfileForm'
import { Welcome } from './pages/Welcome'

// Apart from main.tsx so that the tests can mount the same routes. The open
// posting is inside the list's route: going from one to the next keeps the
// list, and its scroll, in place. So is a search profile, to see what changing
// it does to the list. A resume for a posting is not: it takes the whole width,
// next to the posting.
export const routes: RouteObject[] = [
  {
    Component: Entrance,
    children: [
      {
        path: '/',
        Component: Jobs,
        children: [
          { index: true, Component: NoJobOpen },
          { path: 'jobs/:id', Component: JobDetail },
          // The id of a profile, or 'new'.
          { path: 'searches/:id', Component: SearchProfileForm },
        ],
      },
      { path: '/applications', Component: Applications },
      { path: '/investment', Component: Investment },
      { path: '/resume-versions/:id', Component: ResumeVersion },
      { path: '/welcome', Component: Welcome },
      {
        path: '/resume',
        Component: Facts,
        children: [
          { index: true, Component: NothingOpen },
          { path: 'profile', Component: ProfileForm },
          { path: 'skills', Component: SkillsForm },
          // The id of an item, or 'new'.
          { path: 'experiences/:id', Component: ExperienceForm },
          { path: 'projects/:id', Component: ProjectForm },
          { path: 'education/:id', Component: EducationForm },
          { path: 'certifications/:id', Component: CertificationForm },
          { path: '*', Component: NotFound },
        ],
      },
    ],
  },
]
